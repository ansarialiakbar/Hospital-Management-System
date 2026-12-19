import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError, ConflictError } from '../../src/utils/errors';
import {
  evaluateDoctorCancellationPolicy,
  evaluatePatientCancellationPolicy,
  evaluatePatientRescheduleEligibility,
} from '../../src/utils/policy';
import { renderReceiptHtml } from '../../src/utils/receipt';

const {
  mockFindByUserId,
  mockFindAppointmentByIdForPatient,
  mockDispatchNotificationJob,
  mockInsertInAppAndEmail,
  mockExecuteRefundRow,
  mockTransaction,
} = vi.hoisted(() => ({
  mockFindByUserId: vi.fn(),
  mockFindAppointmentByIdForPatient: vi.fn(),
  mockDispatchNotificationJob: vi.fn(),
  mockInsertInAppAndEmail: vi.fn(),
  mockExecuteRefundRow: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('../../src/config/db', () => ({
  db: {
    transaction: mockTransaction,
  },
  closeDb: vi.fn(),
}));

vi.mock('../../src/modules/patients/patients.repository', () => ({
  patientsRepository: {
    findByUserId: mockFindByUserId,
    findAppointmentByIdForPatient: mockFindAppointmentByIdForPatient,
    getDashboardOverview: vi.fn(),
    listAppointments: vi.fn(),
    listAvailableSlotsForDoctor: vi.fn(),
    listPayments: vi.fn(),
    getReceiptData: vi.fn(),
  },
  mapPatientToDto: vi.fn((p) => p),
}));

vi.mock('../../src/modules/notifications/notifications.queue', () => ({
  dispatchNotificationJob: mockDispatchNotificationJob,
  closeNotificationQueue: vi.fn(),
}));

vi.mock('../../src/modules/notifications/notifications.repository', () => ({
  notificationsRepository: {
    insertInAppAndEmail: mockInsertInAppAndEmail,
  },
}));

vi.mock('../../src/modules/payments/payments.service', () => ({
  paymentsService: {
    executeRefundRow: mockExecuteRefundRow,
  },
}));

import { patientsService } from '../../src/modules/patients/patients.service';

describe('Cancellation Policy & Receipt Security', () => {
  it('evaluates full, partial, and no-refund tiers accurately', () => {
    const now = new Date('2026-12-15T10:00:00Z');

    const full = evaluatePatientCancellationPolicy(
      new Date('2026-12-16T12:00:00Z'),
      now,
      50000,
    );
    expect(full.tierLabel).toBe('FULL_REFUND');
    expect(full.refundAmountPaise).toBe(50000);
    expect(full.releaseSlot).toBe(true);

    const partial = evaluatePatientCancellationPolicy(
      new Date('2026-12-15T18:00:00Z'),
      now,
      50000,
    );
    expect(partial.tierLabel).toBe('PARTIAL_REFUND');
    expect(partial.refundAmountPaise).toBe(25000);
    expect(partial.releaseSlot).toBe(true);

    const noRefund = evaluatePatientCancellationPolicy(
      new Date('2026-12-15T11:30:00Z'),
      now,
      50000,
    );
    expect(noRefund.tierLabel).toBe('NO_REFUND');
    expect(noRefund.refundAmountPaise).toBe(0);
    expect(noRefund.releaseSlot).toBe(false);

    const doctorCancel = evaluateDoctorCancellationPolicy(
      50000,
      new Date('2026-12-15T11:30:00Z'),
      now,
    );
    expect(doctorCancel.tierLabel).toBe('FULL_REFUND');
    expect(doctorCancel.refundAmountPaise).toBe(50000);
    expect(doctorCancel.releaseSlot).toBe(true);

    expect(
      evaluatePatientRescheduleEligibility(
        new Date('2026-12-15T12:00:00Z'),
        new Date('2026-12-15T16:00:00Z'),
        now,
      ),
    ).toMatchObject({ allowed: false, code: 'RESCHEDULE_CUTOFF_PASSED' });

    expect(
      evaluatePatientRescheduleEligibility(
        new Date('2026-12-15T15:00:00Z'),
        new Date('2026-12-15T18:00:00Z'),
        now,
      ),
    ).toEqual({ allowed: true });
  });

  it('escapes HTML characters in generated downloadable receipt', () => {
    const html = renderReceiptHtml({
      receiptNumber: 'RCP-001',
      issuedAt: '2026-12-15T10:00:00Z',
      bookingReference: 'HMS-1001',
      patientName: '<script>alert("xss")</script>',
      patientEmail: 'patient@hms.local',
      doctorName: 'Dr. Rao',
      specialization: 'Cardiology',
      clinicName: 'City Clinic',
      clinicAddress: '10 MG Road',
      appointmentDate: '2026-12-20',
      scheduledStartUtc: '2026-12-20T05:00:00Z',
      timezone: 'Asia/Kolkata',
      amountPaise: 70000,
      currency: 'INR',
      paymentStatus: 'CAPTURED',
      paymentMethod: 'upi',
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_456',
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });
});

describe('PatientsService Cancel & Reschedule Business Rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindByUserId.mockResolvedValue({ id: 'patient-1', user_id: 'user-1' });
    mockInsertInAppAndEmail.mockResolvedValue(['notif-email-1']);
    mockExecuteRefundRow.mockResolvedValue({
      id: 'refund-1',
      paymentId: 'pay-1',
      appointmentId: 'appt-1',
      razorpayRefundId: 'rfnd_test_1',
      amountPaise: 80000,
      status: 'PROCESSED',
      reason: 'Need to travel',
      processedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
  });

  it('prevents cancelling a COMPLETED appointment', async () => {
    const trxMock = Object.assign(
      vi.fn().mockReturnValue({
        where: vi.fn().mockReturnThis(),
        forUpdate: vi.fn().mockReturnThis(),
        first: vi.fn().mockResolvedValue({
          id: 'appt-1',
          patient_id: 'patient-1',
          status: 'COMPLETED',
        }),
      }),
      { fn: { now: () => 'NOW()' }, raw: (s: string) => s },
    );
    mockTransaction.mockImplementation(async (cb: (trx: unknown) => Promise<unknown>) => cb(trxMock));

    await expect(
      patientsService.cancelAppointment('user-1', 'p@hms.local', 'appt-1', {
        reason: 'Too late',
      }),
    ).rejects.toThrow(BadRequestError);
  });

  it('cancels CONFIRMED future appointment, initiates refund, and dispatches notification', async () => {
    const insertedRefunds: unknown[] = [];
    const insertedHistory: unknown[] = [];

    const trxMock = Object.assign(
      vi.fn((table: string) => {
        if (table === 'appointments') {
          return {
            where: vi.fn().mockReturnThis(),
            forUpdate: vi.fn().mockReturnThis(),
            first: vi.fn().mockResolvedValue({
              id: 'appt-1',
              booking_reference: 'HMS-999',
              patient_id: 'patient-1',
              doctor_id: 'doc-1',
              slot_id: 'slot-1',
              scheduled_start_utc: new Date(Date.now() + 48 * 3600 * 1000),
              scheduled_end_utc: new Date(Date.now() + 49 * 3600 * 1000),
              status: 'CONFIRMED',
            }),
            update: vi.fn().mockResolvedValue(1),
          };
        }
        if (table === 'payments') {
          return {
            select: vi.fn().mockReturnThis(),
            where: vi.fn().mockReturnThis(),
            whereIn: vi.fn().mockReturnThis(),
            forUpdate: vi.fn().mockReturnThis(),
            first: vi.fn().mockResolvedValue({ id: 'pay-1', amount_paise: 80000 }),
            update: vi.fn().mockResolvedValue(1),
          };
        }
        if (table === 'appointment_slots') {
          return {
            where: vi.fn().mockReturnThis(),
            update: vi.fn().mockResolvedValue(1),
          };
        }
        if (table === 'appointment_status_history') {
          return {
            insert: vi.fn((payload: unknown) => {
              insertedHistory.push(payload);
              return Promise.resolve([1]);
            }),
          };
        }
        if (table === 'refunds') {
          return {
            where: vi.fn().mockReturnThis(),
            whereIn: vi.fn().mockReturnThis(),
            select: vi.fn().mockResolvedValue([]),
            insert: vi.fn((payload: unknown) => {
              insertedRefunds.push(payload);
              return {
                returning: vi.fn().mockResolvedValue([{ id: 'refund-1' }]),
              };
            }),
          };
        }
        return {};
      }),
      { fn: { now: () => 'NOW()' }, raw: (s: string) => s },
    );

    mockTransaction.mockImplementation(async (cb: (trx: unknown) => Promise<unknown>) => cb(trxMock));

    const outcome = await patientsService.cancelAppointment('user-1', 'p@hms.local', 'appt-1', {
      reason: 'Need to travel',
    });

    expect(outcome.status).toBe('CANCELLED_BY_PATIENT');
    expect(outcome.refundTier).toBe('FULL_REFUND');
    expect(outcome.refundAmountPaise).toBe(80000);
    expect(outcome.refundId).toBe('refund-1');
    expect(outcome.razorpayRefundId).toBe('rfnd_test_1');
    expect(insertedRefunds).toHaveLength(1);
    expect(insertedHistory).toHaveLength(1);
    expect(mockExecuteRefundRow).toHaveBeenCalledWith('refund-1');
    expect(mockDispatchNotificationJob).toHaveBeenCalledWith('notif-email-1');
  });

  it('rejects rescheduling when target slot is not AVAILABLE', async () => {
    const trxMock = Object.assign(
      vi.fn((table: string) => {
        if (table === 'appointments') {
          return {
            where: vi.fn().mockReturnThis(),
            forUpdate: vi.fn().mockReturnThis(),
            first: vi.fn().mockResolvedValue({
              id: 'appt-1',
              booking_reference: 'HMS-999',
              patient_id: 'patient-1',
              doctor_id: 'doc-1',
              slot_id: 'slot-old',
              scheduled_start_utc: new Date(Date.now() + 48 * 3600 * 1000),
              scheduled_end_utc: new Date(Date.now() + 49 * 3600 * 1000),
              status: 'CONFIRMED',
            }),
          };
        }
        if (table === 'appointment_slots') {
          return {
            whereIn: vi.fn().mockReturnThis(),
            orderBy: vi.fn().mockReturnThis(),
            forUpdate: vi.fn().mockResolvedValue([
              { id: 'slot-old', doctor_id: 'doc-1', status: 'BOOKED' },
              {
                id: 'slot-new',
                doctor_id: 'doc-1',
                status: 'BOOKED',
                start_time_utc: new Date(Date.now() + 72 * 3600 * 1000),
              },
            ]),
          };
        }
        return {};
      }),
      { fn: { now: () => 'NOW()' }, raw: (s: string) => s },
    );

    mockTransaction.mockImplementation(async (cb: (trx: unknown) => Promise<unknown>) => cb(trxMock));

    await expect(
      patientsService.rescheduleAppointment('user-1', 'p@hms.local', 'appt-1', {
        newSlotId: 'slot-new',
      }),
    ).rejects.toThrow(ConflictError);
  });
});
