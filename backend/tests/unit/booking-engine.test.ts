import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reserveBookingSchema } from '@hms/shared';
import { generateBookingReference } from '../../src/utils/booking';

const { mockTransaction, findPatientByUserIdMock, findBookingDetailMock } = vi.hoisted(() => ({
  mockTransaction: vi.fn(),
  findPatientByUserIdMock: vi.fn(),
  findBookingDetailMock: vi.fn(),
}));

vi.mock('../../src/config/db', () => ({
  db: {
    transaction: mockTransaction,
  },
}));

vi.mock('../../src/modules/patients/patients.repository', () => ({
  patientsRepository: {
    findByUserId: findPatientByUserIdMock,
  },
}));

vi.mock('../../src/modules/appointments/appointments.repository', () => ({
  appointmentsRepository: {
    findBookingDetailForPatient: findBookingDetailMock,
  },
}));

vi.mock('../../src/modules/appointments/booking-expiry.queue', () => ({
  dispatchBookingExpiryJob: vi.fn().mockResolvedValue(undefined),
  closeBookingExpiryQueue: vi.fn().mockResolvedValue(undefined),
}));

import { appointmentsService } from '../../src/modules/appointments/appointments.service';

describe('Booking Reference & Validation', () => {
  it('generates formatted unique booking references', () => {
    const refs = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const ref = generateBookingReference('2026-12-20');
      expect(ref).toMatch(/^HMS-20261220-[2-9A-HJ-NP-Z]{6}$/);
      refs.add(ref);
    }
    expect(refs.size).toBe(100);
  });

  it('validates and normalizes reserveBookingSchema payloads', () => {
    const valid = reserveBookingSchema.safeParse({
      slotId: '550e8400-e29b-41d4-a716-446655440000',
      serviceId: '',
      reasonForVisit: '   ',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.serviceId).toBeNull();
      expect(valid.data.reasonForVisit).toBeNull();
    }

    const validSession = reserveBookingSchema.safeParse({
      doctorId: '550e8400-e29b-41d4-a716-446655440001',
      availabilityId: '550e8400-e29b-41d4-a716-446655440002',
      appointmentDate: '2026-12-20',
      reasonForVisit: 'Fever',
    });
    expect(validSession.success).toBe(true);

    const missingTarget = reserveBookingSchema.safeParse({
      reasonForVisit: 'Missing slot and session',
    });
    expect(missingTarget.success).toBe(false);

    const invalidSlot = reserveBookingSchema.safeParse({
      slotId: 'not-a-uuid',
    });
    expect(invalidSlot.success).toBe(false);

    const tooLongReason = reserveBookingSchema.safeParse({
      slotId: '550e8400-e29b-41d4-a716-446655440000',
      reasonForVisit: 'x'.repeat(501),
    });
    expect(tooLongReason.success).toBe(false);
  });
});

function createQueryChain(firstResult: unknown) {
  return {
    join: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    whereIn: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    forUpdate: vi.fn().mockReturnThis(),
    first: vi.fn().mockResolvedValue(firstResult),
  };
}

describe('AppointmentsService Unit Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findPatientByUserIdMock.mockResolvedValue({ id: 'pat-1', userId: 'user-1' });
  });

  it('rejects slots in the past with PAST_SLOT', async () => {
    const slotRow = {
      id: 'slot-1',
      doctor_id: 'doc-1',
      slot_date: '2026-01-01',
      start_time_utc: new Date('2026-01-01T09:00:00.000Z'),
      end_time_utc: new Date('2026-01-01T09:30:00.000Z'),
      status: 'AVAILABLE',
      held_until: null,
      held_by_patient_id: null,
    };
    const doctorRow = {
      id: 'doc-1',
      approval_status: 'APPROVED',
      is_accepting_bookings: true,
      consultation_fee_paise: 50000,
      consultation_duration_mins: 30,
      user_is_active: true,
    };

    const trx = vi.fn((table: string) => {
      if (table === 'appointment_slots') return createQueryChain(slotRow);
      if (table === 'doctors as d') return createQueryChain(doctorRow);
      return createQueryChain(null);
    });
    mockTransaction.mockImplementation(async (cb: (t: unknown) => Promise<unknown>) => cb(trx));

    await expect(
      appointmentsService.reserveAppointment('user-1', {
        slotId: '550e8400-e29b-41d4-a716-446655440000',
      }),
    ).rejects.toMatchObject({ code: 'PAST_SLOT', statusCode: 400 });
  });

  it('rejects slots on blocked dates or holidays with DATE_BLOCKED', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const futureDateStr = futureDate.toISOString().slice(0, 10);

    const slotRow = {
      id: 'slot-2',
      doctor_id: 'doc-1',
      slot_date: futureDateStr,
      start_time_utc: futureDate,
      end_time_utc: new Date(futureDate.getTime() + 30 * 60 * 1000),
      status: 'AVAILABLE',
      held_until: null,
      held_by_patient_id: null,
    };
    const doctorRow = {
      id: 'doc-1',
      approval_status: 'APPROVED',
      is_accepting_bookings: true,
      consultation_fee_paise: 50000,
      consultation_duration_mins: 30,
      user_is_active: true,
    };

    const trx = vi.fn((table: string) => {
      if (table === 'appointment_slots') return createQueryChain(slotRow);
      if (table === 'doctors as d') return createQueryChain(doctorRow);
      if (table === 'doctor_availability') return createQueryChain({ id: 'rule-holiday' });
      return createQueryChain(null);
    });
    mockTransaction.mockImplementation(async (cb: (t: unknown) => Promise<unknown>) => cb(trx));

    await expect(
      appointmentsService.reserveAppointment('user-1', {
        slotId: '550e8400-e29b-41d4-a716-446655440000',
      }),
    ).rejects.toMatchObject({ code: 'DATE_BLOCKED', statusCode: 409 });
  });

  it('refuses releaseReservation when payment is AUTHORIZED or CAPTURED', async () => {
    const trx = vi.fn((table: string) => {
      if (table === 'appointments') {
        return createQueryChain({ id: 'appt-1', slot_id: 'slot-1', status: 'PENDING_PAYMENT' });
      }
      if (table === 'payments') {
        return createQueryChain({ id: 'pay-1', status: 'AUTHORIZED' });
      }
      return createQueryChain(null);
    });
    mockTransaction.mockImplementation(async (cb: (t: unknown) => Promise<unknown>) => cb(trx));

    await expect(appointmentsService.releaseReservation('user-1', 'appt-1')).rejects.toMatchObject({
      code: 'PAYMENT_ALREADY_IN_PROGRESS',
      statusCode: 409,
    });
  });
});
