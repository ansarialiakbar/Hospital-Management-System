import { describe, expect, it } from 'vitest';
import {
  updateDoctorQueueSettingsSchema,
  updateQueueAppointmentStatusSchema,
} from '@hms/shared';
import {
  computeQueueMetrics,
  type QueueCalculationEntry,
} from '../../src/modules/queue/queue.calculator';

function makeEntry(overrides: Partial<QueueCalculationEntry>): QueueCalculationEntry {
  return {
    appointmentId: 'appt-1',
    bookingReference: 'HMS-20261220-001',
    patientUserId: 'user-1',
    queueNumber: 1,
    status: 'CONFIRMED',
    patientName: 'Patient',
    patientPhone: null,
    serviceName: null,
    scheduledStartUtc: new Date('2026-12-20T04:30:00.000Z'),
    scheduledEndUtc: new Date('2026-12-20T04:45:00.000Z'),
    estimatedDurationMins: 15,
    checkedInAt: null,
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

describe('Queue EWT Calculator & Schemas', () => {
  it('computes dynamic wait times accounting for in-consultation progress, arrived priority, completed pace, and delays', () => {
    const now = new Date('2026-12-20T05:00:00.000Z');
    const entries: QueueCalculationEntry[] = [
      // Completed 2 consultations of 25 mins each -> blends with 15 min base -> effective 20 mins
      makeEntry({
        appointmentId: 'done-1',
        queueNumber: 1,
        status: 'COMPLETED',
        startedAt: new Date('2026-12-20T04:00:00.000Z'),
        completedAt: new Date('2026-12-20T04:25:00.000Z'),
      }),
      makeEntry({
        appointmentId: 'done-2',
        queueNumber: 2,
        status: 'COMPLETED',
        startedAt: new Date('2026-12-20T04:25:00.000Z'),
        completedAt: new Date('2026-12-20T04:50:00.000Z'),
      }),
      // Currently IN_CONSULTATION started 10 mins ago -> remaining = 20 - 10 = 10 mins
      makeEntry({
        appointmentId: 'current-3',
        queueNumber: 3,
        status: 'IN_CONSULTATION',
        startedAt: new Date('2026-12-20T04:50:00.000Z'),
      }),
      // Token #5 arrived earlier than Token #4 -> prioritized first in active waiting line
      makeEntry({
        appointmentId: 'waiting-4',
        queueNumber: 4,
        status: 'CONFIRMED',
      }),
      makeEntry({
        appointmentId: 'arrived-5',
        queueNumber: 5,
        status: 'ARRIVED',
        checkedInAt: new Date('2026-12-20T04:55:00.000Z'),
      }),
    ];

    const result = computeQueueMetrics(
      entries,
      {
        estimatedConsultationMins: 15,
        delayMins: 5,
        isPaused: false,
      },
      now,
    );

    expect(result.effectiveConsultationMins).toBe(20);
    expect(result.currentServingToken).toBe(3);

    const currentMeta = result.entryMetaByAppointmentId.get('current-3');
    expect(currentMeta).toEqual({
      patientsAhead: 0,
      currentQueuePosition: 1,
      estimatedWaitMins: 0,
    });

    // Arrived Token #5: behind current-3 only (10 mins remaining) + 5 mins delay = 15 mins
    const arrivedMeta = result.entryMetaByAppointmentId.get('arrived-5');
    expect(arrivedMeta).toEqual({
      patientsAhead: 1,
      currentQueuePosition: 2,
      estimatedWaitMins: 15,
    });

    // Unarrived Token #4: behind current-3 (10m) + arrived-5 (20m) + 5m delay = 35 mins
    const unarrivedMeta = result.entryMetaByAppointmentId.get('waiting-4');
    expect(unarrivedMeta).toEqual({
      patientsAhead: 2,
      currentQueuePosition: 3,
      estimatedWaitMins: 35,
    });

    expect(result.summary).toEqual({
      total: 5,
      waiting: 1,
      arrived: 1,
      inConsultation: 1,
      completed: 2,
      noShow: 0,
    });
  });

  it('validates queue transition and settings Zod schemas strictly', () => {
    expect(updateQueueAppointmentStatusSchema.safeParse({ status: 'ARRIVED' }).success).toBe(true);
    expect(updateQueueAppointmentStatusSchema.safeParse({ status: 'INVALID' }).success).toBe(false);

    expect(
      updateDoctorQueueSettingsSchema.safeParse({
        estimatedConsultationMins: 20,
        delayMins: 15,
        isPaused: true,
        pauseReason: 'Emergency procedure',
      }).success,
    ).toBe(true);

    expect(
      updateDoctorQueueSettingsSchema.safeParse({
        estimatedConsultationMins: 2,
      }).success,
    ).toBe(false);
  });
});
