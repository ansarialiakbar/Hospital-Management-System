import crypto from 'node:crypto';
import type { Knex } from 'knex';
import {
  DEFAULT_CURRENCY,
  type AppointmentStatus,
  type CreatePaymentOrderResponse,
  type PaymentFailureReportInput,
  type PaymentReconciliationResponse,
  type PaymentStatus,
  type RefundStatus,
  type RefundSummary,
  type VerifyPaymentResponse,
  type VerifyRazorpayPaymentInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { logger } from '../../config/logger';
import { emitQueueUpdated } from '../../realtime/socket';
import { generateReceiptNumber } from '../../utils/booking';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { notificationsService } from '../notifications/notifications.service';
import { patientsRepository } from '../patients/patients.repository';
import { assignNextQueueNumberInTrx } from '../queue/queue.service';
import { dispatchPaymentReconciliationJob } from './payment-reconciliation.queue';
import {
  defaultRazorpayGateway,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  type RazorpayGateway,
  type RazorpayPaymentEntity,
} from './razorpay.gateway';

interface AppointmentLockRow {
  id: string;
  booking_reference: string;
  patient_id: string;
  doctor_id: string;
  slot_id: string;
  appointment_date: string | Date;
  status: AppointmentStatus;
  queue_number: number | null;
  consultation_fee_paise: number;
  reservation_expires_at: Date | string | null;
}

interface PaymentLockRow {
  id: string;
  appointment_id: string;
  patient_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  razorpay_signature: string | null;
  amount_paise: number;
  currency: string;
  status: PaymentStatus;
  method: string | null;
  receipt_number: string | null;
  failure_code: string | null;
  failure_description: string | null;
  captured_at: Date | string | null;
}

interface PgUniqueError extends Error {
  code?: string;
}

const PROTECTED_PAYMENT_STATUSES: PaymentStatus[] = [
  'CAPTURED',
  'REFUND_PENDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
];

const PAYMENT_STATUS_RANK: Record<PaymentStatus, number> = {
  FAILED: 0,
  CREATED: 1,
  AUTHORIZED: 2,
  CAPTURED: 3,
  REFUND_PENDING: 4,
  PARTIALLY_REFUNDED: 5,
  REFUNDED: 6,
};

function canAdvancePaymentStatus(current: PaymentStatus, target: PaymentStatus): boolean {
  if (current === target) return false;
  if (current === 'FAILED' && target === 'CREATED') return false;
  return PAYMENT_STATUS_RANK[target] > PAYMENT_STATUS_RANK[current];
}

interface RefundDbRow {
  id: string;
  payment_id: string;
  appointment_id: string;
  razorpay_refund_id: string | null;
  amount_paise: number;
  status: RefundStatus;
  reason: string;
  processed_at: Date | null;
  created_at: Date;
}

function mapRefundRow(row: RefundDbRow): RefundSummary {
  return {
    id: row.id,
    paymentId: row.payment_id,
    appointmentId: row.appointment_id,
    razorpayRefundId: row.razorpay_refund_id,
    amountPaise: Number(row.amount_paise),
    status: row.status,
    reason: row.reason,
    processedAt: row.processed_at ? new Date(row.processed_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function isUuidString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export class PaymentsService {
  constructor(private readonly gateway: RazorpayGateway = defaultRazorpayGateway) {}

  private async getPatientContact(userId: string) {
    const row = await db('patients as p')
      .join('users as u', 'p.user_id', 'u.id')
      .where({ 'p.user_id': userId })
      .select<{
        id: string;
        full_name: string;
        phone: string | null;
        email: string;
      }>('p.id', 'p.full_name', 'u.phone', 'u.email')
      .first();

    if (!row) {
      throw new NotFoundError('Patient profile not found');
    }
    return row;
  }

  private assertPaymentMatchesOrder(
    paymentRow: PaymentLockRow,
    rzpPayment: RazorpayPaymentEntity,
  ): void {
    if (rzpPayment.order_id && rzpPayment.order_id !== paymentRow.razorpay_order_id) {
      throw new ConflictError(
        'Razorpay payment does not belong to the expected order',
        'PAYMENT_ORDER_MISMATCH',
      );
    }
    if (
      Number(rzpPayment.amount) !== paymentRow.amount_paise ||
      String(rzpPayment.currency).toUpperCase() !== paymentRow.currency.toUpperCase()
    ) {
      throw new ConflictError(
        'Payment amount or currency does not match the backend order',
        'PAYMENT_AMOUNT_MISMATCH',
      );
    }
  }

  private async promoteCapturedPaymentInTrx(
    trx: Knex.Transaction,
    paymentRow: PaymentLockRow,
    rzpPayment: RazorpayPaymentEntity,
    reason: string,
    actorUserId?: string,
    razorpaySignature?: string,
  ): Promise<AppointmentStatus> {
    this.assertPaymentMatchesOrder(paymentRow, rzpPayment);

    const appt = await trx('appointments')
      .where({ id: paymentRow.appointment_id })
      .forUpdate()
      .first<AppointmentLockRow>();

    if (!appt) {
      throw new NotFoundError('Appointment associated with this payment was not found');
    }

    const slot = await trx('appointment_slots')
      .where({ id: appt.slot_id })
      .forUpdate()
      .first<{ id: string; status: string; held_by_patient_id: string | null }>();

    if (!slot) {
      throw new NotFoundError('Appointment slot associated with this payment was not found');
    }

    const receiptNumber =
      paymentRow.receipt_number ??
      generateReceiptNumber(String(appt.appointment_date).slice(0, 10));

    let nextAppointmentStatus: AppointmentStatus = appt.status;
    let slotClaimNote: string | null = null;

    if (appt.status === 'PENDING_PAYMENT' || appt.status === 'EXPIRED') {
      const canClaimSlot =
        slot.status === 'AVAILABLE' ||
        (slot.status === 'HELD' && slot.held_by_patient_id === appt.patient_id);

      if (canClaimSlot) {
        await trx('appointment_slots')
          .where({ id: slot.id })
          .update({
            status: 'BOOKED',
            held_until: null,
            held_by_patient_id: null,
            version: trx.raw('version + 1'),
          });

        const apptDateStr = String(appt.appointment_date).slice(0, 10);
        const queueNumber =
          appt.queue_number ?? (await assignNextQueueNumberInTrx(trx, appt.doctor_id, apptDateStr));

        await trx('appointments').where({ id: appt.id }).update({
          status: 'CONFIRMED',
          reservation_expires_at: null,
          queue_number: queueNumber,
        });

        await trx('appointment_status_history').insert({
          appointment_id: appt.id,
          from_status: appt.status,
          to_status: 'CONFIRMED',
          changed_by: actorUserId ?? null,
          reason,
          metadata: JSON.stringify({
            razorpayOrderId: paymentRow.razorpay_order_id,
            razorpayPaymentId: rzpPayment.id,
            receiptNumber,
            queueNumber,
          }),
        });

        nextAppointmentStatus = 'CONFIRMED';
      } else {
        slotClaimNote = 'Payment captured after slot was claimed by another booking; refund required';
        await trx('appointment_status_history').insert({
          appointment_id: appt.id,
          from_status: appt.status,
          to_status: appt.status,
          changed_by: actorUserId ?? null,
          reason: slotClaimNote,
          metadata: JSON.stringify({
            razorpayOrderId: paymentRow.razorpay_order_id,
            razorpayPaymentId: rzpPayment.id,
            slotId: slot.id,
            slotStatus: slot.status,
          }),
        });
        logger.error(
          {
            appointmentId: appt.id,
            slotId: slot.id,
            razorpayPaymentId: rzpPayment.id,
          },
          slotClaimNote,
        );
      }
    }

    const paymentUpdates: Record<string, unknown> = {
      razorpay_payment_id: paymentRow.razorpay_payment_id ?? rzpPayment.id,
      method: rzpPayment.method ?? paymentRow.method,
      captured_at: paymentRow.captured_at ?? trx.fn.now(),
      receipt_number: receiptNumber,
      last_reconciled_at: trx.fn.now(),
      failure_code: null,
      failure_description: slotClaimNote,
    };

    if (razorpaySignature && !paymentRow.razorpay_signature) {
      paymentUpdates.razorpay_signature = razorpaySignature;
    }
    if (canAdvancePaymentStatus(paymentRow.status, 'CAPTURED')) {
      paymentUpdates.status = 'CAPTURED';
    }

    await trx('payments').where({ id: paymentRow.id }).update(paymentUpdates);

    return nextAppointmentStatus;
  }

  private async markAuthorizedInTrx(
    trx: Knex.Transaction,
    paymentRow: PaymentLockRow,
    rzpPayment: RazorpayPaymentEntity,
    razorpaySignature?: string,
  ): Promise<void> {
    this.assertPaymentMatchesOrder(paymentRow, rzpPayment);

    const updates: Record<string, unknown> = {
      razorpay_payment_id: paymentRow.razorpay_payment_id ?? rzpPayment.id,
      method: rzpPayment.method ?? paymentRow.method,
      last_reconciled_at: trx.fn.now(),
    };
    if (razorpaySignature && !paymentRow.razorpay_signature) {
      updates.razorpay_signature = razorpaySignature;
    }
    if (canAdvancePaymentStatus(paymentRow.status, 'AUTHORIZED')) {
      updates.status = 'AUTHORIZED';
    }

    await trx('payments').where({ id: paymentRow.id }).update(updates);
  }

  private async markFailedInTrx(
    trx: Knex.Transaction,
    paymentRow: PaymentLockRow,
    failureCode: string | null,
    failureDescription: string | null,
    paymentIdFromGateway?: string | null,
  ): Promise<boolean> {
    if (paymentRow.status !== 'CREATED' && paymentRow.status !== 'FAILED') {
      return false;
    }

    await trx('payments')
      .where({ id: paymentRow.id })
      .update({
        status: 'FAILED',
        razorpay_payment_id: paymentRow.razorpay_payment_id ?? paymentIdFromGateway ?? null,
        failure_code: failureCode,
        failure_description: failureDescription,
        last_reconciled_at: trx.fn.now(),
      });

    return true;
  }

  private async reconcileOrderRowInTrx(
    trx: Knex.Transaction,
    paymentRow: PaymentLockRow,
    actorUserId?: string,
  ): Promise<{
    paymentStatus: PaymentStatus;
    appointmentStatus: AppointmentStatus;
    receiptNumber: string | null;
    reconciled: boolean;
    message: string;
  }> {
    const appt = await trx('appointments')
      .where({ id: paymentRow.appointment_id })
      .forUpdate()
      .first<AppointmentLockRow>();

    if (!appt) {
      throw new NotFoundError('Appointment not found');
    }

    if (PROTECTED_PAYMENT_STATUSES.includes(paymentRow.status)) {
      return {
        paymentStatus: paymentRow.status,
        appointmentStatus: appt.status,
        receiptNumber: paymentRow.receipt_number,
        reconciled: false,
        message: 'Payment is already captured or settled.',
      };
    }

    const attempts = await this.gateway.fetchOrderPayments(paymentRow.razorpay_order_id);
    const captured = attempts.find((a) => a.status === 'captured' || a.captured);
    if (captured) {
      const nextStatus = await this.promoteCapturedPaymentInTrx(
        trx,
        paymentRow,
        captured,
        'Appointment confirmed after payment reconciliation',
        actorUserId,
      );
      const refreshed = await trx('payments')
        .where({ id: paymentRow.id })
        .first<{ status: PaymentStatus; receipt_number: string | null }>();
      return {
        paymentStatus: refreshed?.status ?? 'CAPTURED',
        appointmentStatus: nextStatus,
        receiptNumber: refreshed?.receipt_number ?? null,
        reconciled: true,
        message: 'Captured payment reconciled and appointment confirmed.',
      };
    }

    const authorized = attempts.find((a) => a.status === 'authorized');
    if (authorized) {
      await this.markAuthorizedInTrx(trx, paymentRow, authorized);
      return {
        paymentStatus: 'AUTHORIZED',
        appointmentStatus: appt.status,
        receiptNumber: paymentRow.receipt_number,
        reconciled: paymentRow.status !== 'AUTHORIZED',
        message: 'Payment is authorized at Razorpay and awaiting capture.',
      };
    }

    const failedAttempt = attempts.find((a) => a.status === 'failed');
    if (failedAttempt && attempts.every((a) => a.status === 'failed')) {
      await this.markFailedInTrx(
        trx,
        paymentRow,
        failedAttempt.error_code ?? 'PAYMENT_FAILED',
        failedAttempt.error_description ?? 'Payment attempt failed at Razorpay',
        failedAttempt.id,
      );
      return {
        paymentStatus: 'FAILED',
        appointmentStatus: appt.status,
        receiptNumber: null,
        reconciled: true,
        message: 'Previous payment attempt failed; you may retry payment if your hold is active.',
      };
    }

    await trx('payments').where({ id: paymentRow.id }).update({
      last_reconciled_at: trx.fn.now(),
    });

    return {
      paymentStatus: paymentRow.status,
      appointmentStatus: appt.status,
      receiptNumber: paymentRow.receipt_number,
      reconciled: false,
      message: 'No completed payment recorded on this order yet.',
    };
  }

  async createOrderForAppointment(
    userId: string,
    appointmentId: string,
  ): Promise<CreatePaymentOrderResponse> {
    const patient = await this.getPatientContact(userId);
    const { keyId, mode, isConfigured } = this.gateway.getPublicConfig();

    const result = await db.transaction(async (trx) => {
      const appt = await trx('appointments')
        .where({ id: appointmentId, patient_id: patient.id })
        .forUpdate()
        .first<AppointmentLockRow>();

      if (!appt) {
        throw new NotFoundError('Appointment booking not found');
      }

      if (appt.status === 'CONFIRMED') {
        throw new ConflictError(
          'This appointment is already confirmed and paid.',
          'PAYMENT_ALREADY_COMPLETED',
        );
      }

      const activePayment = await trx('payments')
        .where({ appointment_id: appt.id })
        .whereIn('status', ['CREATED', 'AUTHORIZED', 'CAPTURED'])
        .forUpdate()
        .first<PaymentLockRow>();

      if (activePayment) {
        if (activePayment.status === 'CAPTURED') {
          throw new ConflictError(
            'Payment for this appointment has already been captured.',
            'PAYMENT_ALREADY_COMPLETED',
          );
        }

        if (isConfigured) {
          const reconciled = await this.reconcileOrderRowInTrx(trx, activePayment, userId);
          if (reconciled.paymentStatus === 'CAPTURED') {
            throw new ConflictError(
              'Your previous payment was captured and your appointment is now confirmed.',
              'PAYMENT_ALREADY_COMPLETED',
            );
          }
          if (reconciled.paymentStatus === 'AUTHORIZED') {
            throw new ConflictError(
              'A payment authorization is already in progress. Please check or reconcile status before retrying.',
              'PAYMENT_RECONCILIATION_REQUIRED',
            );
          }
          if (reconciled.paymentStatus === 'CREATED') {
            if (
              appt.status !== 'PENDING_PAYMENT' ||
              (appt.reservation_expires_at &&
                new Date(appt.reservation_expires_at).getTime() <= Date.now())
            ) {
              throw new ConflictError(
                'Your reservation hold expired before payment completion. Please choose another slot.',
                'RESERVATION_EXPIRED',
              );
            }

            return {
              paymentId: activePayment.id,
              appointmentId: appt.id,
              bookingReference: appt.booking_reference,
              razorpayOrderId: activePayment.razorpay_order_id,
              razorpayKeyId: keyId,
              amountPaise: activePayment.amount_paise,
              currency: activePayment.currency,
              mode,
              status: activePayment.status,
              alreadyCaptured: false,
              shouldDispatchReconciliation: false,
            };
          }
        } else if (activePayment.status === 'AUTHORIZED') {
          throw new ConflictError(
            'A payment authorization is already in progress for this booking.',
            'PAYMENT_RECONCILIATION_REQUIRED',
          );
        } else {
          if (
            appt.status !== 'PENDING_PAYMENT' ||
            (appt.reservation_expires_at &&
              new Date(appt.reservation_expires_at).getTime() <= Date.now())
          ) {
            throw new ConflictError(
              'Your reservation hold expired before payment completion. Please choose another slot.',
              'RESERVATION_EXPIRED',
            );
          }

          return {
            paymentId: activePayment.id,
            appointmentId: appt.id,
            bookingReference: appt.booking_reference,
            razorpayOrderId: activePayment.razorpay_order_id,
            razorpayKeyId: keyId,
            amountPaise: activePayment.amount_paise,
            currency: activePayment.currency,
            mode,
            status: activePayment.status,
            alreadyCaptured: false,
            shouldDispatchReconciliation: false,
          };
        }
      }

      if (appt.status !== 'PENDING_PAYMENT') {
        throw new BadRequestError(
          `Cannot initiate payment when appointment status is ${appt.status}`,
          'INVALID_APPOINTMENT_STATE',
        );
      }

      if (
        appt.reservation_expires_at &&
        new Date(appt.reservation_expires_at).getTime() <= Date.now()
      ) {
        throw new ConflictError(
          'Your reservation hold has expired. Please select a slot again.',
          'RESERVATION_EXPIRED',
        );
      }

      const amountPaise = Number(appt.consultation_fee_paise);
      if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
        throw new BadRequestError('Invalid payable consultation fee on appointment');
      }

      const order = await this.gateway.createOrder({
        amountPaise,
        currency: DEFAULT_CURRENCY,
        receipt: appt.booking_reference,
        notes: {
          appointmentId: appt.id,
          bookingReference: appt.booking_reference,
          patientId: patient.id,
        },
      });

      const [inserted] = await trx('payments')
        .insert({
          appointment_id: appt.id,
          patient_id: patient.id,
          razorpay_order_id: order.id,
          amount_paise: amountPaise,
          currency: DEFAULT_CURRENCY,
          status: 'CREATED',
        })
        .returning('id');

      return {
        paymentId: (inserted as { id: string }).id,
        appointmentId: appt.id,
        bookingReference: appt.booking_reference,
        razorpayOrderId: order.id,
        razorpayKeyId: this.gateway.getPublicConfig().keyId,
        amountPaise,
        currency: DEFAULT_CURRENCY,
        mode,
        status: 'CREATED' as PaymentStatus,
        alreadyCaptured: false,
        shouldDispatchReconciliation: true,
      };
    });

    if (result.shouldDispatchReconciliation) {
      await dispatchPaymentReconciliationJob(result.appointmentId, result.paymentId);
    }

    return {
      paymentId: result.paymentId,
      appointmentId: result.appointmentId,
      bookingReference: result.bookingReference,
      razorpayOrderId: result.razorpayOrderId,
      razorpayKeyId: result.razorpayKeyId,
      amountPaise: result.amountPaise,
      currency: result.currency,
      mode: result.mode,
      status: result.status,
      alreadyCaptured: result.alreadyCaptured,
      prefill: {
        name: patient.full_name,
        email: patient.email,
        contact: patient.phone,
      },
    };
  }

  async verifyCheckoutPayment(
    userId: string,
    input: VerifyRazorpayPaymentInput,
  ): Promise<VerifyPaymentResponse> {
    const patient = await patientsRepository.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }

    const signatureValid = verifyCheckoutSignature({
      orderId: input.razorpayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
      keySecret: this.gateway.getKeySecret(),
    });

    if (!signatureValid) {
      throw new BadRequestError(
        'Invalid payment verification signature. Payment could not be confirmed.',
        'INVALID_PAYMENT_SIGNATURE',
      );
    }

    const rzpPayment = await this.gateway.fetchPayment(input.razorpayPaymentId);

    const verifiedResult = await db.transaction(async (trx) => {
      const paymentRow = await trx('payments')
        .where({
          appointment_id: input.appointmentId,
          patient_id: patient.id,
          razorpay_order_id: input.razorpayOrderId,
        })
        .forUpdate()
        .first<PaymentLockRow>();

      if (!paymentRow) {
        throw new NotFoundError('Matching payment order record not found');
      }

      if (paymentRow.status === 'CAPTURED') {
        const appt = await trx('appointments')
          .where({ id: paymentRow.appointment_id })
          .first<{ status: AppointmentStatus }>();
        return {
          paymentId: paymentRow.id,
          appointmentId: paymentRow.appointment_id,
          appointmentStatus: appt?.status ?? ('CONFIRMED' as AppointmentStatus),
          paymentStatus: 'CAPTURED' as PaymentStatus,
          receiptNumber: paymentRow.receipt_number,
          verified: true,
          dispatchReconciliation: false,
        };
      }

      if (rzpPayment.status === 'captured' || rzpPayment.captured) {
        const nextApptStatus = await this.promoteCapturedPaymentInTrx(
          trx,
          paymentRow,
          rzpPayment,
          'Appointment confirmed after Razorpay checkout verification',
          userId,
          input.razorpaySignature,
        );
        const updatedPayment = await trx('payments')
          .where({ id: paymentRow.id })
          .first<{ status: PaymentStatus; receipt_number: string | null }>();

        return {
          paymentId: paymentRow.id,
          appointmentId: paymentRow.appointment_id,
          appointmentStatus: nextApptStatus,
          paymentStatus: updatedPayment?.status ?? ('CAPTURED' as PaymentStatus),
          receiptNumber: updatedPayment?.receipt_number ?? null,
          verified: nextApptStatus === 'CONFIRMED',
          dispatchReconciliation: false,
        };
      }

      if (rzpPayment.status === 'authorized') {
        await this.markAuthorizedInTrx(trx, paymentRow, rzpPayment, input.razorpaySignature);
        const appt = await trx('appointments')
          .where({ id: paymentRow.appointment_id })
          .first<{ status: AppointmentStatus }>();

        return {
          paymentId: paymentRow.id,
          appointmentId: paymentRow.appointment_id,
          appointmentStatus: appt?.status ?? ('PENDING_PAYMENT' as AppointmentStatus),
          paymentStatus: 'AUTHORIZED' as PaymentStatus,
          receiptNumber: null,
          verified: false,
          dispatchReconciliation: true,
        };
      }

      if (rzpPayment.status === 'failed') {
        await this.markFailedInTrx(
          trx,
          paymentRow,
          rzpPayment.error_code ?? 'PAYMENT_FAILED',
          rzpPayment.error_description ?? 'Payment failed at Razorpay',
          rzpPayment.id,
        );
        throw new BadRequestError(
          rzpPayment.error_description ?? 'Payment was declined by the payment gateway.',
          'PAYMENT_FAILED',
        );
      }

      throw new BadRequestError(
        `Payment status (${rzpPayment.status}) is not captured yet. Please wait for confirmation.`,
        'PAYMENT_NOT_CAPTURED',
      );
    });

    if (verifiedResult.dispatchReconciliation) {
      await dispatchPaymentReconciliationJob(
        verifiedResult.appointmentId,
        verifiedResult.paymentId,
        15_000,
      );
    }

    if (verifiedResult.verified && verifiedResult.appointmentStatus === 'CONFIRMED') {
      await notificationsService.notifyAppointmentConfirmed(verifiedResult.appointmentId);
      const apptMeta = await db('appointments')
        .where({ id: verifiedResult.appointmentId })
        .first<{ doctor_id: string; appointment_date: string | Date }>('doctor_id', 'appointment_date');
      if (apptMeta) {
        emitQueueUpdated(apptMeta.doctor_id, String(apptMeta.appointment_date).slice(0, 10));
      }
    }

    return {
      paymentId: verifiedResult.paymentId,
      appointmentId: verifiedResult.appointmentId,
      appointmentStatus: verifiedResult.appointmentStatus,
      paymentStatus: verifiedResult.paymentStatus,
      receiptNumber: verifiedResult.receiptNumber,
      verified: verifiedResult.verified,
    };
  }

  async reportCheckoutFailure(
    userId: string,
    input: PaymentFailureReportInput,
  ): Promise<PaymentReconciliationResponse> {
    const patient = await patientsRepository.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }

    return db.transaction(async (trx) => {
      const paymentRow = await trx('payments')
        .where({
          appointment_id: input.appointmentId,
          patient_id: patient.id,
          razorpay_order_id: input.razorpayOrderId,
        })
        .forUpdate()
        .first<PaymentLockRow>();

      if (!paymentRow) {
        throw new NotFoundError('Payment order record not found');
      }

      const appt = await trx('appointments')
        .where({ id: paymentRow.appointment_id })
        .first<{ status: AppointmentStatus }>();

      if (paymentRow.status === 'AUTHORIZED' || PROTECTED_PAYMENT_STATUSES.includes(paymentRow.status)) {
        return {
          paymentId: paymentRow.id,
          appointmentId: paymentRow.appointment_id,
          appointmentStatus: appt?.status ?? 'CONFIRMED',
          paymentStatus: paymentRow.status,
          reconciled: false,
          message: 'Payment is already authorized or captured; status unchanged.',
        };
      }

      // Check gateway before marking failed so we never discard a payment that succeeded asynchronously
      if (this.gateway.getPublicConfig().isConfigured) {
        const reconciled = await this.reconcileOrderRowInTrx(trx, paymentRow, userId);
        if (reconciled.paymentStatus === 'CAPTURED' || reconciled.paymentStatus === 'AUTHORIZED') {
          return {
            paymentId: paymentRow.id,
            appointmentId: paymentRow.appointment_id,
            ...reconciled,
          };
        }
      }

      await this.markFailedInTrx(
        trx,
        paymentRow,
        input.code ?? 'CHECKOUT_CANCELLED_OR_FAILED',
        input.description ?? 'Payment was cancelled or failed during checkout',
      );

      return {
        paymentId: paymentRow.id,
        appointmentId: paymentRow.appointment_id,
        appointmentStatus: appt?.status ?? 'PENDING_PAYMENT',
        paymentStatus: 'FAILED',
        reconciled: true,
        message: 'Payment attempt marked failed.',
      };
    });
  }

  async reconcileAppointmentPayment(
    userId: string | null,
    appointmentId: string,
  ): Promise<PaymentReconciliationResponse> {
    let patientId: string | null = null;
    if (userId) {
      const patient = await patientsRepository.findByUserId(userId);
      if (!patient) {
        throw new NotFoundError('Patient profile not found');
      }
      patientId = patient.id;
    }

    const outcome = await db.transaction(async (trx) => {
      const apptQuery = trx('appointments').where({ id: appointmentId });
      if (patientId) {
        apptQuery.andWhere({ patient_id: patientId });
      }
      const appt = await apptQuery.forUpdate().first<AppointmentLockRow>();
      if (!appt) {
        throw new NotFoundError('Appointment booking not found');
      }

      const latestPayment = await trx('payments')
        .where({ appointment_id: appt.id })
        .orderBy('created_at', 'desc')
        .forUpdate()
        .first<PaymentLockRow>();

      if (!latestPayment) {
        return {
          paymentId: '',
          appointmentId: appt.id,
          appointmentStatus: appt.status,
          paymentStatus: 'FAILED' as PaymentStatus,
          reconciled: false,
          message: 'No payment attempts exist for this appointment yet.',
        };
      }

      const reconciledOutcome = await this.reconcileOrderRowInTrx(
        trx,
        latestPayment,
        userId ?? undefined,
      );
      return {
        paymentId: latestPayment.id,
        appointmentId: appt.id,
        appointmentStatus: reconciledOutcome.appointmentStatus,
        paymentStatus: reconciledOutcome.paymentStatus,
        reconciled: reconciledOutcome.reconciled,
        message: reconciledOutcome.message,
      };
    });

    if (outcome.reconciled && outcome.appointmentStatus === 'CONFIRMED') {
      await notificationsService.notifyAppointmentConfirmed(outcome.appointmentId);
      const apptMeta = await db('appointments')
        .where({ id: outcome.appointmentId })
        .first<{ doctor_id: string; appointment_date: string | Date }>('doctor_id', 'appointment_date');
      if (apptMeta) {
        emitQueueUpdated(apptMeta.doctor_id, String(apptMeta.appointment_date).slice(0, 10));
      }
    }

    return outcome;
  }

  async handleRazorpayWebhook(params: {
    rawBody: Buffer;
    signature: string;
    eventIdHeader?: string;
  }): Promise<{ received: true; duplicate?: boolean; status: string }> {
    let parsedPayload: Record<string, unknown>;
    try {
      parsedPayload = JSON.parse(params.rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new BadRequestError('Malformed JSON payload in Razorpay webhook', 'INVALID_JSON');
    }

    const eventType = String(parsedPayload.event ?? 'unknown');
    const payloadObj = (parsedPayload.payload ?? {}) as Record<string, unknown>;
    const paymentEntity = ((payloadObj.payment as { entity?: Record<string, unknown> } | undefined)
      ?.entity ?? null) as (RazorpayPaymentEntity & Record<string, unknown>) | null;
    const orderEntity = ((payloadObj.order as { entity?: Record<string, unknown> } | undefined)
      ?.entity ?? null) as Record<string, unknown> | null;
    const refundEntity = ((payloadObj.refund as { entity?: Record<string, unknown> } | undefined)
      ?.entity ?? null) as (Record<string, unknown> | null);

    const razorpayOrderId =
      (paymentEntity?.order_id as string | undefined) ??
      (orderEntity?.id as string | undefined) ??
      null;
    const razorpayPaymentId =
      (paymentEntity?.id as string | undefined) ??
      (refundEntity?.payment_id as string | undefined) ??
      null;

    const eventId =
      params.eventIdHeader?.trim() ||
      (typeof parsedPayload.id === 'string' && parsedPayload.id) ||
      `sha256-${crypto.createHash('sha256').update(params.rawBody).digest('hex')}`;

    const signatureValid = verifyWebhookSignature({
      rawBody: params.rawBody,
      signature: params.signature,
      webhookSecret: this.gateway.getWebhookSecret(),
    });

    let webhookRowId: string | null = null;
    try {
      const [inserted] = await db('payment_webhook_events')
        .insert({
          razorpay_event_id: eventId,
          event_type: eventType,
          razorpay_order_id: razorpayOrderId,
          razorpay_payment_id: razorpayPaymentId,
          payload: JSON.stringify(parsedPayload),
          signature_valid: signatureValid,
          processing_status: signatureValid ? 'RECEIVED' : 'FAILED',
          error_message: signatureValid ? null : 'Invalid Razorpay webhook signature',
        })
        .returning('id');
      webhookRowId = (inserted as { id: string }).id;
    } catch (err) {
      const pgErr = err as PgUniqueError;
      if (pgErr.code === '23505') {
        const existing = await db('payment_webhook_events')
          .where({ razorpay_event_id: eventId })
          .first<{ id: string; signature_valid: boolean; processing_status: string }>();

        if (existing && existing.signature_valid) {
          return { received: true, duplicate: true, status: existing.processing_status };
        }

        if (existing && !existing.signature_valid && signatureValid) {
          await db('payment_webhook_events').where({ id: existing.id }).update({
            signature_valid: true,
            payload: JSON.stringify(parsedPayload),
            processing_status: 'RECEIVED',
            error_message: null,
          });
          webhookRowId = existing.id;
        } else {
          throw new BadRequestError('Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
        }
      } else {
        throw err;
      }
    }

    if (!signatureValid) {
      throw new BadRequestError('Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    let finalProcessingStatus: 'PROCESSED' | 'IGNORED' = 'IGNORED';
    let confirmedAppointmentId: string | null = null;
    let processedRefundNotif: {
      appointmentId: string;
      refundAmountPaise: number;
      razorpayRefundId: string | null;
    } | null = null;

    await db.transaction(async (trx) => {
      if (
        (eventType === 'payment.captured' || eventType === 'order.paid') &&
        paymentEntity &&
        razorpayOrderId
      ) {
        const paymentRow = await trx('payments')
          .where({ razorpay_order_id: razorpayOrderId })
          .forUpdate()
          .first<PaymentLockRow>();

        if (paymentRow) {
          if (PROTECTED_PAYMENT_STATUSES.includes(paymentRow.status)) {
            finalProcessingStatus = 'IGNORED';
          } else {
            const nextStatus = await this.promoteCapturedPaymentInTrx(
              trx,
              paymentRow,
              paymentEntity,
              `Appointment confirmed via Razorpay webhook (${eventType})`,
            );
            if (nextStatus === 'CONFIRMED') {
              confirmedAppointmentId = paymentRow.appointment_id;
            }
            finalProcessingStatus = 'PROCESSED';
          }
        }
      } else if (eventType === 'payment.authorized' && paymentEntity && razorpayOrderId) {
        const paymentRow = await trx('payments')
          .where({ razorpay_order_id: razorpayOrderId })
          .forUpdate()
          .first<PaymentLockRow>();

        if (paymentRow) {
          if (PROTECTED_PAYMENT_STATUSES.includes(paymentRow.status)) {
            finalProcessingStatus = 'IGNORED';
          } else {
            await this.markAuthorizedInTrx(trx, paymentRow, paymentEntity);
            finalProcessingStatus = 'PROCESSED';
          }
        }
      } else if (eventType === 'payment.failed' && paymentEntity && razorpayOrderId) {
        const paymentRow = await trx('payments')
          .where({ razorpay_order_id: razorpayOrderId })
          .forUpdate()
          .first<PaymentLockRow>();

        if (paymentRow) {
          const updated = await this.markFailedInTrx(
            trx,
            paymentRow,
            paymentEntity.error_code ?? 'PAYMENT_FAILED',
            paymentEntity.error_description ?? 'Payment failed notification received via webhook',
            paymentEntity.id,
          );
          finalProcessingStatus = updated ? 'PROCESSED' : 'IGNORED';
        }
      } else if (
        (eventType === 'refund.created' ||
          eventType === 'refund.processed' ||
          eventType === 'refund.failed') &&
        refundEntity &&
        razorpayPaymentId
      ) {
        const paymentRow = await trx('payments')
          .where({ razorpay_payment_id: razorpayPaymentId })
          .forUpdate()
          .first<PaymentLockRow>();

        if (paymentRow) {
          const refundId = String(refundEntity.id ?? '');
          const refundAmount = Number(refundEntity.amount ?? 0);
          const nextRefundStatus: RefundStatus =
            eventType === 'refund.processed'
              ? 'PROCESSED'
              : eventType === 'refund.failed'
                ? 'FAILED'
                : 'INITIATED';

          const refundNotes = (refundEntity.notes ?? {}) as Record<string, unknown>;
          const hmsRefundId = isUuidString(refundNotes.hmsRefundId)
            ? refundNotes.hmsRefundId
            : null;

          const existingRefund = refundId
            ? await trx('refunds')
                .where({ razorpay_refund_id: refundId })
                .first<{ id: string; status: RefundStatus }>('id', 'status')
            : undefined;
          const linkedLocalRefund =
            !existingRefund && hmsRefundId
              ? await trx('refunds')
                  .where({ id: hmsRefundId, payment_id: paymentRow.id })
                  .first<{ id: string; status: RefundStatus }>('id', 'status')
              : undefined;

          const matchedRefund = existingRefund ?? linkedLocalRefund;

          if (matchedRefund) {
            if (matchedRefund.status === 'PROCESSED' && nextRefundStatus !== 'PROCESSED') {
              // Out-of-order refund.created or refund.failed must never regress a processed refund
              finalProcessingStatus = 'IGNORED';
            } else {
              await trx('refunds')
                .where({ id: matchedRefund.id })
                .update({
                  razorpay_refund_id: refundId || undefined,
                  status: nextRefundStatus,
                  processed_at: nextRefundStatus === 'PROCESSED' ? trx.fn.now() : null,
                });
              await this.syncPaymentRefundStatusInTrx(trx, paymentRow);
              if (nextRefundStatus === 'PROCESSED' && refundAmount > 0) {
                processedRefundNotif = {
                  appointmentId: paymentRow.appointment_id,
                  refundAmountPaise: refundAmount,
                  razorpayRefundId: refundId || null,
                };
              }
              finalProcessingStatus = 'PROCESSED';
            }
          } else {
            if (refundId && refundAmount > 0) {
              await trx('refunds').insert({
                payment_id: paymentRow.id,
                appointment_id: paymentRow.appointment_id,
                razorpay_refund_id: refundId,
                amount_paise: refundAmount,
                status: nextRefundStatus,
                reason: `Synced from Razorpay webhook (${eventType})`,
                processed_at: nextRefundStatus === 'PROCESSED' ? trx.fn.now() : null,
              });
            }

            await this.syncPaymentRefundStatusInTrx(trx, paymentRow);
            if (nextRefundStatus === 'PROCESSED' && refundAmount > 0) {
              processedRefundNotif = {
                appointmentId: paymentRow.appointment_id,
                refundAmountPaise: refundAmount,
                razorpayRefundId: refundId || null,
              };
            }
            finalProcessingStatus = 'PROCESSED';
          }
        }
      }

      if (webhookRowId) {
        await trx('payment_webhook_events').where({ id: webhookRowId }).update({
          processing_status: finalProcessingStatus,
          processed_at: trx.fn.now(),
        });
      }
    });

    if (confirmedAppointmentId) {
      await notificationsService.notifyAppointmentConfirmed(confirmedAppointmentId);
      const apptMeta = await db('appointments')
        .where({ id: confirmedAppointmentId })
        .first<{ doctor_id: string; appointment_date: string | Date }>('doctor_id', 'appointment_date');
      if (apptMeta) {
        emitQueueUpdated(apptMeta.doctor_id, String(apptMeta.appointment_date).slice(0, 10));
      }
    }

    if (processedRefundNotif) {
      await notificationsService.notifyRefundProcessed(processedRefundNotif);
    }

    return { received: true, status: finalProcessingStatus };
  }

  private async syncPaymentRefundStatusInTrx(
    trx: Knex.Transaction,
    paymentRow: PaymentLockRow,
  ): Promise<PaymentStatus> {
    const refundRows = await trx('refunds')
      .where({ payment_id: paymentRow.id })
      .whereIn('status', ['INITIATED', 'PROCESSED'])
      .select<{ amount_paise: number; status: RefundStatus }[]>('amount_paise', 'status');

    const processedTotal = refundRows
      .filter((r) => r.status === 'PROCESSED')
      .reduce((acc, r) => acc + Number(r.amount_paise), 0);
    const hasPending = refundRows.some((r) => r.status === 'INITIATED');

    let targetStatus: PaymentStatus = paymentRow.status;
    if (processedTotal >= paymentRow.amount_paise) {
      targetStatus = 'REFUNDED';
    } else if (processedTotal > 0) {
      targetStatus = 'PARTIALLY_REFUNDED';
    } else if (hasPending) {
      targetStatus = 'REFUND_PENDING';
    } else if (paymentRow.status === 'REFUND_PENDING') {
      // All pending refunds failed at the gateway; revert back to CAPTURED so payment remains refundable
      targetStatus = 'CAPTURED';
    }

    const canRevertFailedPending =
      paymentRow.status === 'REFUND_PENDING' && targetStatus === 'CAPTURED';

    if (canAdvancePaymentStatus(paymentRow.status, targetStatus) || canRevertFailedPending) {
      await trx('payments').where({ id: paymentRow.id }).update({ status: targetStatus });
      return targetStatus;
    }

    return paymentRow.status;
  }

  private mapGatewayRefundStatus(status: 'pending' | 'processed' | 'failed'): RefundStatus {
    if (status === 'processed') return 'PROCESSED';
    if (status === 'failed') return 'FAILED';
    return 'INITIATED';
  }

  async executeRefundRow(refundId: string): Promise<RefundSummary> {
    const refundMeta = await db('refunds as r')
      .join('payments as p', 'r.payment_id', 'p.id')
      .where('r.id', refundId)
      .select<
        RefundDbRow & {
          razorpay_payment_id: string | null;
          payment_status: PaymentStatus;
        }
      >('r.*', 'p.razorpay_payment_id', 'p.status as payment_status')
      .first();

    if (!refundMeta) {
      throw new NotFoundError('Refund record not found');
    }

    if (refundMeta.status !== 'INITIATED') {
      return mapRefundRow(refundMeta);
    }

    const { isConfigured } = this.gateway.getPublicConfig();
    if (!isConfigured || !refundMeta.razorpay_payment_id) {
      return mapRefundRow(refundMeta);
    }

    let rzpRefund = refundMeta.razorpay_refund_id
      ? await this.gateway.fetchRefund(refundMeta.razorpay_refund_id)
      : undefined;

    if (!rzpRefund) {
      // Reconcile existing gateway refunds first to prevent duplicate charges across retries
      const existingRzpRefunds = await this.gateway
        .fetchPaymentRefunds(refundMeta.razorpay_payment_id)
        .catch(() => []);
      rzpRefund = existingRzpRefunds.find(
        (candidate) => candidate.notes?.hmsRefundId === refundMeta.id,
      );
    }

    if (!rzpRefund) {
      rzpRefund = await this.gateway.initiateRefund({
        paymentId: refundMeta.razorpay_payment_id,
        amountPaise: Number(refundMeta.amount_paise),
        notes: {
          appointmentId: refundMeta.appointment_id,
          hmsRefundId: refundMeta.id,
          reason: refundMeta.reason,
        },
      });
    }

    const nextStatus = this.mapGatewayRefundStatus(rzpRefund.status);
    let becameProcessed = false;

    const updatedSummary = await db.transaction(async (trx) => {
      const lockedRefund = await trx('refunds')
        .where({ id: refundMeta.id })
        .forUpdate()
        .first<RefundDbRow>();
      const lockedPayment = await trx('payments')
        .where({ id: refundMeta.payment_id })
        .forUpdate()
        .first<PaymentLockRow>();

      if (!lockedRefund || !lockedPayment) {
        throw new NotFoundError('Refund or payment record not found');
      }

      if (lockedRefund.status === 'PROCESSED') {
        return mapRefundRow(lockedRefund);
      }

      const [updated] = await trx('refunds')
        .where({ id: lockedRefund.id })
        .update({
          razorpay_refund_id: rzpRefund.id,
          status: nextStatus,
          processed_at: nextStatus === 'PROCESSED' ? trx.fn.now() : lockedRefund.processed_at,
        })
        .returning('*');

      if (nextStatus === 'PROCESSED') {
        becameProcessed = true;
      }

      await this.syncPaymentRefundStatusInTrx(trx, lockedPayment);
      return mapRefundRow(updated as RefundDbRow);
    });

    if (becameProcessed) {
      await notificationsService.notifyRefundProcessed({
        appointmentId: updatedSummary.appointmentId,
        refundAmountPaise: updatedSummary.amountPaise,
        razorpayRefundId: updatedSummary.razorpayRefundId,
      });
    }

    return updatedSummary;
  }

  async reconcilePaymentRefunds(
    actorUserId: string | null,
    paymentId: string,
  ): Promise<{ paymentId: string; paymentStatus: PaymentStatus; refunds: RefundSummary[] }> {
    const paymentRow = await db('payments as p')
      .join('patients as pat', 'p.patient_id', 'pat.id')
      .where('p.id', paymentId)
      .select<{ id: string; user_id: string; status: PaymentStatus }>(
        'p.id',
        'pat.user_id',
        'p.status',
      )
      .first();

    if (!paymentRow || (actorUserId !== null && paymentRow.user_id !== actorUserId)) {
      throw new NotFoundError('Payment record not found');
    }

    const pendingRows = await db('refunds')
      .where({ payment_id: paymentId, status: 'INITIATED' })
      .select<{ id: string }[]>('id');

    for (const pending of pendingRows) {
      try {
        await this.executeRefundRow(pending.id);
      } catch (err) {
        logger.warn({ err, refundId: pending.id, paymentId }, 'Refund reconciliation attempt deferred');
      }
    }

    const [freshPayment, refundRows] = await Promise.all([
      db('payments').where({ id: paymentId }).first<{ status: PaymentStatus }>('status'),
      db('refunds')
        .where({ payment_id: paymentId })
        .orderBy('created_at', 'desc')
        .select<RefundDbRow[]>('*'),
    ]);

    return {
      paymentId,
      paymentStatus: freshPayment?.status ?? paymentRow.status,
      refunds: refundRows.map(mapRefundRow),
    };
  }

  async initiateRefund(input: {
    paymentId: string;
    amountPaise?: number;
    reason: string;
    initiatedByUserId?: string;
  }): Promise<RefundSummary> {
    const createdOrExistingId = await db.transaction(async (trx) => {
      const paymentRow = await trx('payments')
        .where({ id: input.paymentId })
        .forUpdate()
        .first<PaymentLockRow>();

      if (!paymentRow) {
        throw new NotFoundError('Payment record not found');
      }

      const pendingUnlinkedRefund = await trx('refunds')
        .where({ payment_id: paymentRow.id, status: 'INITIATED' })
        .whereNull('razorpay_refund_id')
        .forUpdate()
        .first<RefundDbRow>();

      if (pendingUnlinkedRefund && paymentRow.status === 'REFUND_PENDING') {
        return pendingUnlinkedRefund.id;
      }

      if (paymentRow.status !== 'CAPTURED' && paymentRow.status !== 'PARTIALLY_REFUNDED') {
        throw new ConflictError(
          `Refund cannot be initiated when payment status is ${paymentRow.status}`,
          'PAYMENT_NOT_REFUNDABLE',
        );
      }

      if (!paymentRow.razorpay_payment_id) {
        throw new ConflictError(
          'Cannot refund payment without a confirmed Razorpay payment ID',
          'MISSING_GATEWAY_PAYMENT_ID',
        );
      }

      const existingRefunds = await trx('refunds')
        .where({ payment_id: paymentRow.id })
        .whereIn('status', ['INITIATED', 'PROCESSED'])
        .select<{ amount_paise: number }[]>('amount_paise');

      const alreadyAllocated = existingRefunds.reduce(
        (sum, row) => sum + Number(row.amount_paise),
        0,
      );
      const remainingPaise = paymentRow.amount_paise - alreadyAllocated;

      if (remainingPaise <= 0) {
        throw new ConflictError(
          'This payment has already been fully refunded or has a full refund pending',
          'REFUND_ALREADY_PROCESSED',
        );
      }

      const refundAmount = input.amountPaise ?? remainingPaise;
      if (refundAmount <= 0 || refundAmount > remainingPaise) {
        throw new BadRequestError(
          `Refund amount (${refundAmount} paise) exceeds remaining refundable balance (${remainingPaise} paise)`,
          'INVALID_REFUND_AMOUNT',
        );
      }

      const [inserted] = await trx('refunds')
        .insert({
          payment_id: paymentRow.id,
          appointment_id: paymentRow.appointment_id,
          razorpay_refund_id: null,
          amount_paise: refundAmount,
          status: 'INITIATED',
          reason: input.reason,
          initiated_by: input.initiatedByUserId ?? null,
        })
        .returning('id');

      await this.syncPaymentRefundStatusInTrx(trx, paymentRow);
      return (inserted as { id: string }).id;
    });

    return this.executeRefundRow(createdOrExistingId);
  }
}

export const paymentsService = new PaymentsService();
