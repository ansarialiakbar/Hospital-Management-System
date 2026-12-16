import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import {
  expireBookingReservationById,
  sweepExpiredBookingReservations,
} from '../src/processors/booking-expiry.processor';

interface MockExpiryConfig {
  apptRow?: {
    id: string;
    slot_id: string;
    status: string;
    reservation_expires_at: Date | string | null;
  };
  expiredBatch?: Array<{ id: string; slot_id: string }>;
  protectedPaymentIds?: string[];
}

function createMockTrxDb(config: MockExpiryConfig) {
  const apptUpdates: Array<{ where: unknown; data: unknown }> = [];
  const slotUpdates: Array<{ where: unknown; data: unknown }> = [];
  const historyInserts: unknown[] = [];

  const trxFn = vi.fn((table: string) => {
    let lastWhere: Record<string, unknown> = {};

    const chain = {
      where: vi.fn().mockImplementation((w: Record<string, unknown>) => {
        lastWhere = w;
        return chain;
      }),
      whereIn: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      forUpdate: vi.fn().mockReturnThis(),
      skipLocked: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue(config.expiredBatch ?? []),
      select: vi.fn().mockImplementation(() => {
        if (table === 'appointments') {
          return chain;
        }
        return Promise.resolve([]);
      }),
      first: vi.fn().mockImplementation(async () => {
        if (table === 'appointments') {
          return config.apptRow;
        }
        if (table === 'payments') {
          const apptId = String(lastWhere.appointment_id ?? '');
          return config.protectedPaymentIds?.includes(apptId)
            ? { id: 'pay-protected', status: 'AUTHORIZED' }
            : undefined;
        }
        return undefined;
      }),
      update: vi.fn().mockImplementation(async (data: unknown) => {
        if (table === 'appointments') {
          apptUpdates.push({ where: lastWhere, data });
        } else if (table === 'appointment_slots') {
          slotUpdates.push({ where: lastWhere, data });
        }
        return 1;
      }),
      insert: vi.fn().mockImplementation(async (data: unknown) => {
        if (table === 'appointment_status_history') {
          historyInserts.push(data);
        }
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

  return { db, apptUpdates, slotUpdates, historyInserts };
}

describe('Booking Expiry Processor', () => {
  it('expires an unpaid overdue hold and restores slot to AVAILABLE', async () => {
    const { db, apptUpdates, slotUpdates, historyInserts } = createMockTrxDb({
      apptRow: {
        id: 'appt-1',
        slot_id: 'slot-1',
        status: 'PENDING_PAYMENT',
        reservation_expires_at: new Date(Date.now() - 5000),
      },
    });

    const outcome = await expireBookingReservationById('appt-1', db);
    expect(outcome).toBe('EXPIRED');
    expect(apptUpdates).toEqual([{ where: { id: 'appt-1' }, data: { status: 'EXPIRED' } }]);
    expect(historyInserts).toHaveLength(1);
    expect(slotUpdates[0]?.data).toMatchObject({
      status: 'AVAILABLE',
      held_until: null,
      held_by_patient_id: null,
    });
  });

  it('skips expiration when hold has not reached expiry timestamp yet', async () => {
    const { db, apptUpdates } = createMockTrxDb({
      apptRow: {
        id: 'appt-future',
        slot_id: 'slot-2',
        status: 'PENDING_PAYMENT',
        reservation_expires_at: new Date(Date.now() + 60_000),
      },
    });

    const outcome = await expireBookingReservationById('appt-future', db);
    expect(outcome).toBe('SKIPPED');
    expect(apptUpdates).toHaveLength(0);
  });

  it('skips expiration when a payment is AUTHORIZED or CAPTURED', async () => {
    const { db, apptUpdates, slotUpdates } = createMockTrxDb({
      apptRow: {
        id: 'appt-paid',
        slot_id: 'slot-3',
        status: 'PENDING_PAYMENT',
        reservation_expires_at: new Date(Date.now() - 5000),
      },
      protectedPaymentIds: ['appt-paid'],
    });

    const outcome = await expireBookingReservationById('appt-paid', db);
    expect(outcome).toBe('SKIPPED');
    expect(apptUpdates).toHaveLength(0);
    expect(slotUpdates).toHaveLength(0);
  });

  it('sweeps expired unpaid holds while skipping protected appointments', async () => {
    const { db, apptUpdates } = createMockTrxDb({
      expiredBatch: [
        { id: 'appt-unpaid', slot_id: 'slot-u' },
        { id: 'appt-protected', slot_id: 'slot-p' },
      ],
      protectedPaymentIds: ['appt-protected'],
    });

    const count = await sweepExpiredBookingReservations(db, 20);
    expect(count).toBe(1);
    expect(apptUpdates).toEqual([
      { where: { id: 'appt-unpaid' }, data: { status: 'EXPIRED' } },
    ]);
  });
});
