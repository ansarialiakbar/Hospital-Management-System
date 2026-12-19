import type {
  AppointmentAuditDetail,
  AppointmentStatus,
  AvailableRescheduleSession,
  AvailableRescheduleSlot,
  CancelAppointmentOutcome,
  CancellationPolicyPreview,
  PaginatedResponse,
  PatientAppointmentItem,
  PatientAppointmentsQueryInput,
  PatientCancelAppointmentInput,
  PatientDashboardOverview,
  PatientPaymentItem,
  PatientPaymentsQueryInput,
  PatientReceiptData,
  PatientRescheduleAppointmentInput,
  RefundStatus,
  SlotStatus,
} from '@hms/shared';
import { db } from '../../config/db';
import { logger } from '../../config/logger';
import { emitQueueUpdated } from '../../realtime/socket';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import {
  evaluatePatientCancellationPolicy,
  evaluatePatientRescheduleEligibility,
} from '../../utils/policy';
import { allocateSessionSlotInTrx } from '../appointments/session-allocator';
import { dispatchNotificationJob } from '../notifications/notifications.queue';
import { notificationsRepository } from '../notifications/notifications.repository';
import { notificationsService } from '../notifications/notifications.service';
import { paymentsService } from '../payments/payments.service';
import { assignNextQueueNumberInTrx } from '../queue/queue.service';
import { patientsRepository } from './patients.repository';

interface LockedAppointmentRow {
  id: string;
  booking_reference: string;
  patient_id: string;
  doctor_id: string;
  slot_id: string;
  appointment_date: Date | string;
  scheduled_start_utc: Date;
  scheduled_end_utc: Date;
  status: AppointmentStatus;
  queue_number: number | null;
}

interface LockedSlotRow {
  id: string;
  doctor_id: string;
  slot_date: Date | string;
  start_time_utc: Date;
  end_time_utc: Date;
  status: SlotStatus;
}

export class PatientsService {
  private async requirePatientProfile(userId: string) {
    const patient = await patientsRepository.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }
    return patient;
  }

  async getDashboardOverview(userId: string): Promise<PatientDashboardOverview> {
    return patientsRepository.getDashboardOverview(userId);
  }

  async listAppointments(
    userId: string,
    query: PatientAppointmentsQueryInput,
  ): Promise<PaginatedResponse<PatientAppointmentItem>> {
    const patient = await this.requirePatientProfile(userId);
    return patientsRepository.listAppointments(patient.id, query);
  }

  async getRescheduleSlots(
    userId: string,
    appointmentId: string,
  ): Promise<AvailableRescheduleSlot[]> {
    const patient = await this.requirePatientProfile(userId);
    const appointment = await patientsRepository.findAppointmentByIdForPatient(
      patient.id,
      appointmentId,
    );
    if (!appointment) {
      throw new NotFoundError('Appointment not found');
    }
    if (appointment.status !== 'CONFIRMED' && appointment.status !== 'PENDING_PAYMENT') {
      throw new BadRequestError(
        'Only upcoming confirmed or pending-payment appointments can be rescheduled',
        'INVALID_APPOINTMENT_STATE',
      );
    }
    return patientsRepository.listAvailableSlotsForDoctor(appointment.doctor.id);
  }

  async getRescheduleSessions(
    userId: string,
    appointmentId: string,
  ): Promise<AvailableRescheduleSession[]> {
    const patient = await this.requirePatientProfile(userId);
    const appointment = await patientsRepository.findAppointmentByIdForPatient(
      patient.id,
      appointmentId,
    );
    if (!appointment) {
      throw new NotFoundError('Appointment not found');
    }
    if (appointment.status !== 'CONFIRMED' && appointment.status !== 'PENDING_PAYMENT') {
      throw new BadRequestError(
        'Only upcoming confirmed or pending-payment appointments can be rescheduled',
        'INVALID_APPOINTMENT_STATE',
      );
    }
    return patientsRepository.listAvailableSessionsForDoctor(
      appointment.doctor.id,
      appointment.doctor.timezone,
    );
  }

  async getCancellationPreview(
    userId: string,
    appointmentId: string,
  ): Promise<CancellationPolicyPreview> {
    const patient = await this.requirePatientProfile(userId);
    const appointment = await patientsRepository.findAppointmentByIdForPatient(
      patient.id,
      appointmentId,
    );
    if (!appointment) {
      throw new NotFoundError('Appointment not found');
    }

    const now = new Date();
    const canCancel =
      (appointment.status === 'PENDING_PAYMENT' || appointment.status === 'CONFIRMED') &&
      new Date(appointment.scheduledEndUtc).getTime() > now.getTime();

    const paidAmountPaise =
      appointment.payment &&
      ['CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(
        appointment.payment.status,
      )
        ? appointment.payment.amountPaise
        : 0;

    const alreadyRefundedPaise = appointment.payment?.refundedAmountPaise ?? 0;
    const refundableBalance = Math.max(0, paidAmountPaise - alreadyRefundedPaise);
    const policy = evaluatePatientCancellationPolicy(
      new Date(appointment.scheduledStartUtc),
      now,
      refundableBalance,
    );

    return {
      appointmentId: appointment.id,
      appointmentStatus: appointment.status,
      canCancel,
      paidAmountPaise,
      alreadyRefundedPaise,
      hoursBeforeStart: Number(policy.hoursBeforeStart.toFixed(2)),
      refundPercentage: policy.refundPercentage,
      refundAmountPaise: policy.refundAmountPaise,
      tierLabel: policy.tierLabel,
      slotWillBeReleased: policy.releaseSlot,
      policySummary: canCancel
        ? policy.policySummary
        : `Appointments in ${appointment.status} status or past appointments cannot be cancelled.`,
    };
  }

  async cancelAppointment(
    userId: string,
    userEmail: string,
    appointmentId: string,
    input: PatientCancelAppointmentInput,
  ): Promise<CancelAppointmentOutcome> {
    const patient = await this.requirePatientProfile(userId);
    const notificationIds: string[] = [];

    const outcome = await db.transaction(async (trx) => {
      const appointment = await trx<LockedAppointmentRow>('appointments')
        .where({ id: appointmentId, patient_id: patient.id })
        .forUpdate()
        .first();

      if (!appointment) {
        throw new NotFoundError('Appointment not found');
      }

      if (appointment.status !== 'PENDING_PAYMENT' && appointment.status !== 'CONFIRMED') {
        throw new BadRequestError(
          `Cannot cancel an appointment in ${appointment.status} status`,
          'CANNOT_CANCEL',
        );
      }

      const now = new Date();
      if (new Date(appointment.scheduled_end_utc).getTime() <= now.getTime()) {
        throw new BadRequestError('Cannot cancel a past or ended appointment', 'PAST_APPOINTMENT');
      }

      const capturedPayment = await trx('payments')
        .select('id', 'amount_paise')
        .where({ appointment_id: appointment.id })
        .whereIn('status', ['CAPTURED', 'PARTIALLY_REFUNDED'])
        .forUpdate()
        .first<{ id: string; amount_paise: number }>();

      let refundableBalance = 0;
      if (capturedPayment) {
        const existingRefundRows = await trx('refunds')
          .where({ payment_id: capturedPayment.id })
          .whereIn('status', ['INITIATED', 'PROCESSED'])
          .select<{ amount_paise: number }[]>('amount_paise');
        const alreadyAllocated = existingRefundRows.reduce(
          (sum, row) => sum + Number(row.amount_paise),
          0,
        );
        refundableBalance = Math.max(0, Number(capturedPayment.amount_paise) - alreadyAllocated);
      }

      const policy = evaluatePatientCancellationPolicy(
        new Date(appointment.scheduled_start_utc),
        now,
        refundableBalance,
      );

      await trx('appointments')
        .where({ id: appointment.id })
        .update({
          status: 'CANCELLED_BY_PATIENT',
          cancellation_reason: input.reason,
          cancelled_by: userId,
          cancelled_at: trx.fn.now(),
        });

      const slotReleased =
        policy.releaseSlot && new Date(appointment.scheduled_start_utc).getTime() > now.getTime();

      if (slotReleased) {
        await trx('appointment_slots')
          .where({ id: appointment.slot_id })
          .update({
            status: 'AVAILABLE',
            held_until: null,
            held_by_patient_id: null,
            version: trx.raw('version + 1'),
          });
      }

      let createdRefundId: string | null = null;
      if (capturedPayment && policy.refundAmountPaise > 0) {
        await trx('payments')
          .where({ id: capturedPayment.id })
          .update({ status: 'REFUND_PENDING' });

        const insertedRefunds = await trx('refunds')
          .insert({
            payment_id: capturedPayment.id,
            appointment_id: appointment.id,
            amount_paise: policy.refundAmountPaise,
            status: 'INITIATED',
            reason: input.reason,
            initiated_by: userId,
          })
          .returning('id');
        const firstInserted = Array.isArray(insertedRefunds) ? insertedRefunds[0] : undefined;
        createdRefundId =
          typeof firstInserted === 'object' && firstInserted !== null && 'id' in firstInserted
            ? String((firstInserted as { id: string }).id)
            : null;
      }

      await trx('appointment_status_history').insert({
        appointment_id: appointment.id,
        from_status: appointment.status,
        to_status: 'CANCELLED_BY_PATIENT',
        changed_by: userId,
        reason: input.reason,
        metadata: JSON.stringify({
          cancelledByRole: 'PATIENT',
          refundId: createdRefundId,
          refundTier: policy.tierLabel,
          refundPercentage: policy.refundPercentage,
          refundAmountPaise: policy.refundAmountPaise,
          slotReleased,
        }),
      });

      const createdNotifs = await notificationsRepository.insertInAppAndEmail(
        {
          userId,
          email: userEmail,
          appointmentId: appointment.id,
          eventType: 'APPOINTMENT_CANCELLED',
          subject: `Appointment ${appointment.booking_reference} Cancelled`,
          body:
            policy.refundAmountPaise > 0
              ? `Your appointment (${appointment.booking_reference}) has been cancelled. A refund of INR ${(policy.refundAmountPaise / 100).toFixed(2)} (${policy.refundPercentage}%) is initiated.`
              : `Your appointment (${appointment.booking_reference}) has been cancelled.`,
          payload: {
            bookingReference: appointment.booking_reference,
            refundAmountPaise: policy.refundAmountPaise,
            refundPercentage: policy.refundPercentage,
          },
        },
        trx,
      );
      notificationIds.push(...createdNotifs);

      return {
        appointmentId: appointment.id,
        status: 'CANCELLED_BY_PATIENT' as const,
        refundTier: policy.tierLabel,
        refundAmountPaise: policy.refundAmountPaise,
        createdRefundId,
        doctorId: appointment.doctor_id,
        appointmentDate: appointment.appointment_date
          ? String(appointment.appointment_date).slice(0, 10)
          : null,
      };
    });

    let finalRefundStatus: RefundStatus | null = outcome.createdRefundId ? 'INITIATED' : null;
    let razorpayRefundId: string | null = null;
    if (outcome.createdRefundId) {
      try {
        const executed = await paymentsService.executeRefundRow(outcome.createdRefundId);
        finalRefundStatus = executed.status;
        razorpayRefundId = executed.razorpayRefundId;
      } catch (err) {
        logger.warn(
          { err, refundId: outcome.createdRefundId, appointmentId },
          'Automatic Razorpay refund execution deferred; refund remains trackable in REFUND_PENDING',
        );
      }
    }

    await Promise.allSettled(notificationIds.map((id) => dispatchNotificationJob(id)));
    if (outcome.doctorId && outcome.appointmentDate) {
      emitQueueUpdated(outcome.doctorId, outcome.appointmentDate);
    }
    await notificationsService.notifyDoctorAppointmentCancelled(appointmentId, input.reason);
    return {
      appointmentId: outcome.appointmentId,
      status: outcome.status,
      refundTier: outcome.refundTier,
      refundAmountPaise: outcome.refundAmountPaise,
      refundId: outcome.createdRefundId,
      refundStatus: finalRefundStatus,
      razorpayRefundId,
    };
  }

  async rescheduleAppointment(
    userId: string,
    userEmail: string,
    appointmentId: string,
    input: PatientRescheduleAppointmentInput,
  ): Promise<PatientAppointmentItem> {
    const patient = await this.requirePatientProfile(userId);
    const notificationIds: string[] = [];

    const rescheduledDates = await db.transaction(async (trx) => {
      const appointment = await trx<LockedAppointmentRow>('appointments')
        .where({ id: appointmentId, patient_id: patient.id })
        .forUpdate()
        .first();

      if (!appointment) {
        throw new NotFoundError('Appointment not found');
      }

      if (appointment.status !== 'CONFIRMED' && appointment.status !== 'PENDING_PAYMENT') {
        throw new BadRequestError(
          `Cannot reschedule an appointment in ${appointment.status} status`,
          'CANNOT_RESCHEDULE',
        );
      }

      const eligibility = evaluatePatientRescheduleEligibility(
        new Date(appointment.scheduled_start_utc),
        new Date(appointment.scheduled_end_utc),
        new Date(),
      );
      if (!eligibility.allowed) {
        throw new BadRequestError(
          eligibility.message ?? 'Appointment cannot be rescheduled',
          eligibility.code ?? 'CANNOT_RESCHEDULE',
        );
      }

      let newSlotIdToUse: string;
      let newSlotDateStr: string;
      let scheduledStartUtc: Date;
      let scheduledEndUtc: Date;

      if (input.newAvailabilityId && input.newDate) {
        const oldApptDate = String(appointment.appointment_date).slice(0, 10);
        const oldSlot = await trx<LockedSlotRow>('appointment_slots')
          .where({ id: appointment.slot_id })
          .forUpdate()
          .first();

        const allocated = await allocateSessionSlotInTrx(trx, {
          doctorId: appointment.doctor_id,
          availabilityId: input.newAvailabilityId,
          appointmentDate: input.newDate,
        });

        if (
          input.newDate === oldApptDate &&
          allocated.sessionStartUtc.getTime() === new Date(appointment.scheduled_start_utc).getTime()
        ) {
          throw new BadRequestError(
            'Please choose a different session or date to reschedule',
            'SAME_SESSION',
          );
        }

        if (oldSlot) {
          await trx('appointment_slots')
            .where({ id: oldSlot.id })
            .update({
              status: 'AVAILABLE',
              held_until: null,
              held_by_patient_id: null,
              version: trx.raw('version + 1'),
            });
        }

        newSlotIdToUse = allocated.slot.id;
        newSlotDateStr = input.newDate;
        scheduledStartUtc = allocated.sessionStartUtc;
        scheduledEndUtc = allocated.sessionEndUtc;
      } else {
        if (!input.newSlotId) {
          throw new BadRequestError('Please select a new session or slot', 'INVALID_RESCHEDULE');
        }
        if (appointment.slot_id === input.newSlotId) {
          throw new BadRequestError('Please choose a different slot to reschedule', 'SAME_SLOT');
        }

        // Lock old and new slots in deterministic UUID order to prevent deadlocks
        const slotIdsToLock = [appointment.slot_id, input.newSlotId].sort();
        const lockedSlots = await trx<LockedSlotRow>('appointment_slots')
          .whereIn('id', slotIdsToLock)
          .orderBy('id', 'asc')
          .forUpdate();

        const oldSlot = lockedSlots.find((s) => s.id === appointment.slot_id);
        const newSlot = lockedSlots.find((s) => s.id === input.newSlotId);

        if (!newSlot) {
          throw new NotFoundError('Selected target slot does not exist');
        }
        if (newSlot.doctor_id !== appointment.doctor_id) {
          throw new BadRequestError(
            'Rescheduling is only allowed to slots with the same doctor',
            'DOCTOR_MISMATCH',
          );
        }
        if (newSlot.status !== 'AVAILABLE') {
          throw new ConflictError('Selected slot is no longer available', 'SLOT_UNAVAILABLE');
        }
        if (new Date(newSlot.start_time_utc).getTime() <= Date.now()) {
          throw new BadRequestError('Cannot reschedule to a past time slot', 'PAST_SLOT');
        }

        if (oldSlot) {
          await trx('appointment_slots')
            .where({ id: oldSlot.id })
            .update({
              status: 'AVAILABLE',
              held_until: null,
              held_by_patient_id: null,
              version: trx.raw('version + 1'),
            });
        }

        newSlotIdToUse = newSlot.id;
        newSlotDateStr = String(newSlot.slot_date).slice(0, 10);
        scheduledStartUtc = newSlot.start_time_utc;
        scheduledEndUtc = newSlot.end_time_utc;
      }

      const targetSlotStatus: SlotStatus =
        appointment.status === 'CONFIRMED' ? 'BOOKED' : 'HELD';

      await trx('appointment_slots')
        .where({ id: newSlotIdToUse })
        .update({
          status: targetSlotStatus,
          held_until: targetSlotStatus === 'HELD' ? trx.raw(`NOW() + INTERVAL '10 minutes'`) : null,
          held_by_patient_id: targetSlotStatus === 'HELD' ? patient.id : null,
          version: trx.raw('version + 1'),
        });

      let nextQueueNumber: number | null = appointment.queue_number;
      const oldApptDateStr = String(appointment.appointment_date).slice(0, 10);

      if (appointment.status === 'CONFIRMED' && (newSlotDateStr !== oldApptDateStr || nextQueueNumber === null)) {
        nextQueueNumber = await assignNextQueueNumberInTrx(
          trx,
          appointment.doctor_id,
          newSlotDateStr,
        );
      }

      await trx('appointments')
        .where({ id: appointment.id })
        .update({
          slot_id: newSlotIdToUse,
          appointment_date: newSlotDateStr,
          scheduled_start_utc: scheduledStartUtc,
          scheduled_end_utc: scheduledEndUtc,
          queue_number: nextQueueNumber,
        });

      await trx('appointment_status_history').insert({
        appointment_id: appointment.id,
        from_status: appointment.status,
        to_status: appointment.status,
        changed_by: userId,
        reason: input.reason ?? 'Rescheduled by patient',
        metadata: JSON.stringify({
          action: 'RESCHEDULED_SESSION',
          previousSlotId: appointment.slot_id,
          newSlotId: newSlotIdToUse,
          previousStartUtc: appointment.scheduled_start_utc,
          newStartUtc: scheduledStartUtc,
        }),
      });

      const createdNotifs = await notificationsRepository.insertInAppAndEmail(
        {
          userId,
          email: userEmail,
          appointmentId: appointment.id,
          eventType: 'APPOINTMENT_RESCHEDULED',
          subject: `Appointment ${appointment.booking_reference} Rescheduled`,
          body: `Your appointment (${appointment.booking_reference}) has been rescheduled to ${new Date(scheduledStartUtc).toISOString()}.`,
          payload: {
            bookingReference: appointment.booking_reference,
            newSlotId: newSlotIdToUse,
            newStartUtc: scheduledStartUtc,
          },
        },
        trx,
      );
      notificationIds.push(...createdNotifs);
      return {
        previousStartUtc: new Date(appointment.scheduled_start_utc),
        newStartUtc: new Date(scheduledStartUtc),
        doctorId: appointment.doctor_id,
        oldDateStr: oldApptDateStr,
        newDateStr: newSlotDateStr,
      };
    });

    await Promise.allSettled(notificationIds.map((id) => dispatchNotificationJob(id)));
    emitQueueUpdated(rescheduledDates.doctorId, rescheduledDates.oldDateStr);
    if (rescheduledDates.newDateStr !== rescheduledDates.oldDateStr) {
      emitQueueUpdated(rescheduledDates.doctorId, rescheduledDates.newDateStr);
    }
    await notificationsService.notifyDoctorAppointmentRescheduled(
      appointmentId,
      rescheduledDates.previousStartUtc,
      rescheduledDates.newStartUtc,
    );

    const updated = await patientsRepository.findAppointmentByIdForPatient(patient.id, appointmentId);
    if (!updated) {
      throw new NotFoundError('Appointment not found');
    }
    return updated;
  }

  async listPayments(
    userId: string,
    query: PatientPaymentsQueryInput,
  ): Promise<PaginatedResponse<PatientPaymentItem>> {
    const patient = await this.requirePatientProfile(userId);
    return patientsRepository.listPayments(patient.id, query);
  }

  async getAppointmentAudit(userId: string, appointmentId: string): Promise<AppointmentAuditDetail> {
    const patient = await this.requirePatientProfile(userId);
    const detail = await patientsRepository.getAppointmentAuditDetail(patient.id, appointmentId);
    if (!detail) {
      throw new NotFoundError('Appointment not found');
    }
    return detail;
  }

  async getReceipt(userId: string, paymentId: string): Promise<PatientReceiptData> {
    const patient = await this.requirePatientProfile(userId);
    const receipt = await patientsRepository.getReceiptData(patient.id, paymentId);
    if (!receipt) {
      throw new NotFoundError('Payment receipt not found');
    }
    return receipt;
  }
}

export const patientsService = new PatientsService();
