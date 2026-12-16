import type { Queue } from 'bullmq';
import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import {
  scheduleAppointmentReminders,
  scheduleDoctorDailySummaries,
} from '../src/jobs/schedulers';
import type { NotificationJobData } from '../src/queues';

describe('Notification Schedulers (Reminders & Doctor Daily Summary)', () => {
  it('enqueues idempotent patient reminders for confirmed upcoming appointments', async () => {
    const insertedPayloads: Array<Array<Record<string, unknown>>> = [];
    const upcomingRows = [
      {
        appointment_id: 'appt-r1',
        booking_reference: 'HMS-20261220-REM001',
        scheduled_start_utc: '2026-12-20T05:30:00.000Z',
        patient_user_id: 'user-p1',
        patient_name: 'Patient One',
        patient_email: 'p1@hms.test',
        patient_phone: '+919999999999',
        doctor_name: 'Dr. Rao',
        clinic_name: 'Pulse Clinic',
        clinic_address: '10 MG Road',
        timezone: 'Asia/Kolkata',
      },
    ];

    const selectChain = {
      join: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhereRaw: vi.fn().mockReturnThis(),
      whereNotExists: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue(upcomingRows),
    };

    const insertChain = {
      insert: vi.fn().mockImplementation((rows: Array<Record<string, unknown>>) => {
        insertedPayloads.push(rows);
        return {
          returning: vi.fn().mockResolvedValue(
            rows.map((r, idx) => ({ id: `notif-${idx + 1}`, channel: r.channel })),
          ),
        };
      }),
    };

    const db = Object.assign(
      vi.fn((table: string) => (table === 'notifications' ? insertChain : selectChain)),
      {
        fn: { now: () => 'NOW()' },
        raw: (sql: string) => sql,
      },
    ) as unknown as Knex;

    const addMock = vi.fn().mockResolvedValue({});
    const queue = { add: addMock } as unknown as Queue<NotificationJobData>;

    const count = await scheduleAppointmentReminders(queue, db, 24);
    expect(count).toBe(1);
    expect(insertedPayloads[0]?.some((r) => r.event_type === 'APPOINTMENT_REMINDER')).toBe(true);
    expect(addMock).toHaveBeenCalled();
  });

  it('sends doctor daily appointment summary once per local date after morning hour', async () => {
    const doctorsList = [
      {
        doctor_id: 'doc-1',
        user_id: 'user-d1',
        full_name: 'Dr. Meera',
        email: 'doc@hms.test',
        timezone: 'Asia/Kolkata',
      },
    ];
    const todaysAppts = [
      {
        booking_reference: 'HMS-20261220-SUM001',
        scheduled_start_utc: '2026-12-20T04:30:00.000Z',
        patient_name: 'Asha',
      },
    ];

    const insertedBatches: Array<Array<Record<string, unknown>>> = [];
    const doctorsChain = {
      join: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue(doctorsList),
    };
    const apptsChain = {
      join: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      whereIn: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockResolvedValue(todaysAppts),
    };
    const notifChain = {
      where: vi.fn().mockReturnThis(),
      whereRaw: vi.fn().mockReturnThis(),
      first: vi.fn().mockResolvedValue(undefined),
      insert: vi.fn().mockImplementation((rows: Array<Record<string, unknown>>) => {
        insertedBatches.push(rows);
        return {
          returning: vi.fn().mockResolvedValue(
            rows.map((r, idx) => ({ id: `sum-${idx + 1}`, channel: r.channel })),
          ),
        };
      }),
    };

    const db = Object.assign(
      vi.fn((table: string) => {
        if (table === 'doctors as d') return doctorsChain;
        if (table === 'appointments as a') return apptsChain;
        return notifChain;
      }),
      { fn: { now: () => 'NOW()' } },
    ) as unknown as Knex;

    const addMock = vi.fn().mockResolvedValue({});
    const queue = { add: addMock } as unknown as Queue<NotificationJobData>;

    // 04:00 UTC = 09:30 AM IST (>= 8 AM local)
    const count = await scheduleDoctorDailySummaries(
      queue,
      db,
      new Date('2026-12-20T04:00:00.000Z'),
      8,
    );
    expect(count).toBe(1);
    expect(insertedBatches[0]?.[0]?.subject).toContain('2026-12-20');
    expect(insertedBatches[0]?.[0]?.body).toContain('HMS-20261220-SUM001');
    expect(addMock).toHaveBeenCalledTimes(1);
  });
});
