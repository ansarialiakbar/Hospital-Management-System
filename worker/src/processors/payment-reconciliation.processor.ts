import crypto from 'node:crypto';
import type { Knex } from 'knex';
import type { PaymentStatus } from '@hms/shared';
import { workerDb, workerEnv, workerLogger } from '../config';

export interface WorkerRazorpayPaymentAttempt {
  id: string;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  order_id: string | null;
  method: string | null;
  captured: boolean;
  error_code: string | null;
  error_description: string | null;
}

export interface RazorpayOrderPaymentsFetcher {
  fetchOrderPayments(orderId: string): Promise<WorkerRazorpayPaymentAttempt[] | null>;
}

function makeReceiptNumber(dateStr: string): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const compactDate = dateStr.replace(/-/g, '').slice(0, 8);
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[(bytes[i] ?? 0) % alphabet.length];
  }
  return `RCP-${compactDate}-${suffix}`;
}

export const defaultRazorpayOrderPaymentsFetcher: RazorpayOrderPaymentsFetcher = {
  async fetchOrderPayments(orderId: string) {
    const isLive = workerEnv.RAZORPAY_MODE === 'live';
    const keyId =
      (isLive ? workerEnv.RAZORPAY_LIVE_KEY_ID : workerEnv.RAZORPAY_TEST_KEY_ID)?.trim() ?? '';
    const keySecret =
      (isLive ? workerEnv.RAZORPAY_LIVE_KEY_SECRET : workerEnv.RAZORPAY_TEST_KEY_SECRET)?.trim() ??
      '';

    if (!keyId || !keySecret) {
      return null;
    }

    const token = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const response = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`,
      {
        headers: {
          Authorization: `Basic ${token}`,
          'Content-Type': 'application/json',
        },
      },
    );

    if (!response.ok) {
      throw new Error(`Razorpay reconciliation request failed with status ${response.status}`);
    }

    const body = (await response.json()) as { items?: WorkerRazorpayPaymentAttempt[] };
    return Array.isArray(body.items) ? body.items : [];
  },
};

export async function reconcilePaymentById(
  paymentId: string,
  db: Knex = workerDb,
  fetcher: RazorpayOrderPaymentsFetcher = defaultRazorpayOrderPaymentsFetcher,
): Promise<'CONFIRMED' | 'AUTHORIZED' | 'FAILED' | 'SKIPPED'> {
  return db.transaction(async (trx) => {
    const payment = await trx('payments')
      .where({ id: paymentId })
      .forUpdate()
      .first<{
        id: string;
        appointment_id: string;
        patient_id: string;
        razorpay_order_id: string;
        razorpay_payment_id: string | null;
        amount_paise: number;
        currency: string;
        status: PaymentStatus;
        method: string | null;
        receipt_number: string | null;
      }>();

    if (
      !payment ||
      payment.status === 'CAPTURED' ||
      payment.status === 'REFUND_PENDING' ||
      payment.status === 'PARTIALLY_REFUNDED' ||
      payment.status === 'REFUNDED'
    ) {
      return 'SKIPPED';
    }

    const attempts = await fetcher.fetchOrderPayments(payment.razorpay_order_id);
    if (!attempts) {
      return 'SKIPPED';
    }

    const appt = await trx('appointments')
      .where({ id: payment.appointment_id })
      .forUpdate()
      .first<{
        id: string;
        patient_id: string;
        slot_id: string;
        appointment_date: string | Date;
        status: string;
      }>();

    if (!appt) {
      return 'SKIPPED';
    }

    const captured = attempts.find(
      (a) =>
        (a.status === 'captured' || a.captured) &&
        Number(a.amount) === payment.amount_paise &&
        String(a.currency).toUpperCase() === payment.currency.toUpperCase(),
    );

    if (captured) {
      const receiptNumber =
        payment.receipt_number ??
        makeReceiptNumber(String(appt.appointment_date).slice(0, 10));

      if (appt.status === 'PENDING_PAYMENT' || appt.status === 'EXPIRED') {
        const slot = await trx('appointment_slots')
          .where({ id: appt.slot_id })
          .forUpdate()
          .first<{ id: string; status: string; held_by_patient_id: string | null }>();

        if (
          slot &&
          (slot.status === 'AVAILABLE' ||
            (slot.status === 'HELD' && slot.held_by_patient_id === appt.patient_id))
        ) {
          await trx('appointment_slots')
            .where({ id: slot.id })
            .update({
              status: 'BOOKED',
              held_until: null,
              held_by_patient_id: null,
              version: trx.raw('version + 1'),
            });

          await trx('appointments').where({ id: appt.id }).update({
            status: 'CONFIRMED',
            reservation_expires_at: null,
          });

          await trx('appointment_status_history').insert({
            appointment_id: appt.id,
            from_status: appt.status,
            to_status: 'CONFIRMED',
            reason: 'Confirmed via background payment reconciliation',
            metadata: JSON.stringify({
              razorpayOrderId: payment.razorpay_order_id,
              razorpayPaymentId: captured.id,
              receiptNumber,
            }),
          });
        }
      }

      await trx('payments').where({ id: payment.id }).update({
        status: 'CAPTURED',
        razorpay_payment_id: payment.razorpay_payment_id ?? captured.id,
        method: captured.method ?? payment.method,
        captured_at: trx.fn.now(),
        receipt_number: receiptNumber,
        last_reconciled_at: trx.fn.now(),
        failure_code: null,
        failure_description: null,
      });

      workerLogger.info(
        { paymentId: payment.id, appointmentId: appt.id },
        'Reconciled captured payment in worker',
      );
      return 'CONFIRMED';
    }

    const authorized = attempts.find((a) => a.status === 'authorized');
    if (authorized) {
      await trx('payments').where({ id: payment.id }).update({
        status: 'AUTHORIZED',
        razorpay_payment_id: payment.razorpay_payment_id ?? authorized.id,
        method: authorized.method ?? payment.method,
        last_reconciled_at: trx.fn.now(),
      });
      return 'AUTHORIZED';
    }

    const failed = attempts.find((a) => a.status === 'failed');
    if (failed && attempts.every((a) => a.status === 'failed')) {
      await trx('payments').where({ id: payment.id }).update({
        status: 'FAILED',
        razorpay_payment_id: payment.razorpay_payment_id ?? failed.id,
        failure_code: failed.error_code ?? 'PAYMENT_FAILED',
        failure_description: failed.error_description ?? 'Payment failed at gateway',
        last_reconciled_at: trx.fn.now(),
      });
      return 'FAILED';
    }

    await trx('payments').where({ id: payment.id }).update({
      last_reconciled_at: trx.fn.now(),
    });
    return 'SKIPPED';
  });
}

export async function sweepUncertainPayments(
  db: Knex = workerDb,
  fetcher: RazorpayOrderPaymentsFetcher = defaultRazorpayOrderPaymentsFetcher,
  limit = 25,
): Promise<number> {
  const rows = await db('payments')
    .select<{ id: string }[]>('id')
    .where(function whereUncertain() {
      this.where({ status: 'AUTHORIZED' }).orWhere(function whereStaleCreated() {
        this.where({ status: 'CREATED' }).andWhereRaw(
          "created_at <= NOW() - INTERVAL '2 minutes'",
        );
      });
    })
    .orderBy('created_at', 'asc')
    .limit(limit);

  let reconciledCount = 0;
  for (const row of rows) {
    const outcome = await reconcilePaymentById(row.id, db, fetcher);
    if (outcome !== 'SKIPPED') {
      reconciledCount += 1;
    }
  }

  return reconciledCount;
}
