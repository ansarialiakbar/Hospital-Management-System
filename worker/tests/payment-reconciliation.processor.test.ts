import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import {
  reconcilePaymentById,
  type RazorpayOrderPaymentsFetcher,
} from '../src/processors/payment-reconciliation.processor';

interface MockReconcileConfig {
  paymentRow?: {
    id: string;
    appointment_id: string;
    patient_id: string;
    razorpay_order_id: string;
    razorpay_payment_id: string | null;
    amount_paise: number;
    currency: string;
    status: string;
    method: string | null;
    receipt_number: string | null;
  };
  apptRow?: {
    id: string;
    patient_id: string;
    slot_id: string;
    appointment_date: string;
    status: string;
  };
  slotRow?: {
    id: string;
    status: string;
    held_by_patient_id: string | null;
  };
}

function createMockTrxDb(config: MockReconcileConfig) {
  const updates: Array<{ table: string; data: unknown }> = [];
  const inserts: Array<{ table: string; data: unknown }> = [];

  const trxFn = vi.fn((table: string) => {
    const chain = {
      where: vi.fn().mockReturnThis(),
      forUpdate: vi.fn().mockReturnThis(),
      first: vi.fn().mockImplementation(async () => {
        if (table === 'payments') return config.paymentRow;
        if (table === 'appointments') return config.apptRow;
        if (table === 'appointment_slots') return config.slotRow;
        return undefined;
      }),
      update: vi.fn().mockImplementation(async (data: unknown) => {
        updates.push({ table, data });
        return 1;
      }),
      insert: vi.fn().mockImplementation(async (data: unknown) => {
        inserts.push({ table, data });
        return [1];
      }),
    };
    return chain;
  });

  const trx = Object.assign(trxFn, {
    fn: { now: () => 'NOW()' },
    raw: (sql: string) => sql,
  });

  const db = {
    transaction: vi.fn(async (cb: (t: unknown) => Promise<unknown>) => cb(trx)),
  } as unknown as Knex;

  return { db, updates, inserts };
}

describe('Payment Reconciliation Processor', () => {
  it('promotes an AUTHORIZED payment with captured Razorpay attempt to CONFIRMED booking', async () => {
    const { db, updates, inserts } = createMockTrxDb({
      paymentRow: {
        id: 'pay-1',
        appointment_id: 'appt-1',
        patient_id: 'pat-1',
        razorpay_order_id: 'order_1',
        razorpay_payment_id: null,
        amount_paise: 50000,
        currency: 'INR',
        status: 'AUTHORIZED',
        method: null,
        receipt_number: null,
      },
      apptRow: {
        id: 'appt-1',
        patient_id: 'pat-1',
        slot_id: 'slot-1',
        appointment_date: '2026-12-20',
        status: 'PENDING_PAYMENT',
      },
      slotRow: {
        id: 'slot-1',
        status: 'HELD',
        held_by_patient_id: 'pat-1',
      },
    });

    const fetcher: RazorpayOrderPaymentsFetcher = {
      fetchOrderPayments: vi.fn().mockResolvedValue([
        {
          id: 'pay_rzp_1',
          amount: 50000,
          currency: 'INR',
          status: 'captured',
          order_id: 'order_1',
          method: 'upi',
          captured: true,
          error_code: null,
          error_description: null,
        },
      ]),
    };

    const outcome = await reconcilePaymentById('pay-1', db, fetcher);
    expect(outcome).toBe('CONFIRMED');
    expect(updates.some((u) => u.table === 'appointment_slots')).toBe(true);
    expect(updates.some((u) => u.table === 'appointments')).toBe(true);
    expect(updates.some((u) => u.table === 'payments')).toBe(true);
    expect(inserts).toHaveLength(1);
  });

  it('skips already CAPTURED payments without querying gateway', async () => {
    const { db } = createMockTrxDb({
      paymentRow: {
        id: 'pay-2',
        appointment_id: 'appt-2',
        patient_id: 'pat-1',
        razorpay_order_id: 'order_2',
        razorpay_payment_id: 'pay_rzp_2',
        amount_paise: 50000,
        currency: 'INR',
        status: 'CAPTURED',
        method: 'upi',
        receipt_number: 'RCP-20261220-ABCDEF',
      },
    });

    const fetcher: RazorpayOrderPaymentsFetcher = {
      fetchOrderPayments: vi.fn(),
    };

    const outcome = await reconcilePaymentById('pay-2', db, fetcher);
    expect(outcome).toBe('SKIPPED');
    expect(fetcher.fetchOrderPayments).not.toHaveBeenCalled();
  });

  it('marks CREATED payment as FAILED when all gateway attempts failed', async () => {
    const { db, updates } = createMockTrxDb({
      paymentRow: {
        id: 'pay-3',
        appointment_id: 'appt-3',
        patient_id: 'pat-1',
        razorpay_order_id: 'order_3',
        razorpay_payment_id: null,
        amount_paise: 50000,
        currency: 'INR',
        status: 'CREATED',
        method: null,
        receipt_number: null,
      },
      apptRow: {
        id: 'appt-3',
        patient_id: 'pat-1',
        slot_id: 'slot-3',
        appointment_date: '2026-12-20',
        status: 'PENDING_PAYMENT',
      },
    });

    const fetcher: RazorpayOrderPaymentsFetcher = {
      fetchOrderPayments: vi.fn().mockResolvedValue([
        {
          id: 'pay_rzp_fail',
          amount: 50000,
          currency: 'INR',
          status: 'failed',
          order_id: 'order_3',
          method: 'card',
          captured: false,
          error_code: 'BAD_REQUEST_ERROR',
          error_description: 'Card declined',
        },
      ]),
    };

    const outcome = await reconcilePaymentById('pay-3', db, fetcher);
    expect(outcome).toBe('FAILED');
    expect(updates[0]).toMatchObject({
      table: 'payments',
      data: expect.objectContaining({
        status: 'FAILED',
        failure_code: 'BAD_REQUEST_ERROR',
      }),
    });
  });
});
