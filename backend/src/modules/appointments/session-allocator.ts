import type { Knex } from 'knex';
import type { PublicDoctorSession, SlotStatus } from '@hms/shared';
import { BadRequestError, ConflictError } from '../../utils/errors';
import { getLocalDateString } from '../../utils/timezone';
import type { AvailabilityRecord } from '../availability/availability.repository';
import { buildSessionsForDateFromRules } from '../availability/availability.service';

export interface AllocatedSessionSlotResult {
  slot: {
    id: string;
    doctor_id: string;
    slot_date: string;
    start_time_utc: Date;
    end_time_utc: Date;
    status: SlotStatus;
    held_until: Date | null;
    held_by_patient_id: string | null;
  };
  session: PublicDoctorSession;
  sessionStartUtc: Date;
  sessionEndUtc: Date;
  doctor: {
    id: string;
    approval_status: string;
    is_accepting_bookings: boolean;
    consultation_fee_paise: number;
    consultation_duration_mins: number;
    timezone: string;
    user_is_active: boolean;
  };
}

export async function reclaimExpiredHoldsInTrx(
  trx: Knex.Transaction,
  doctorId: string,
  slotDate: string,
): Promise<void> {
  const staleSlots = await trx('appointment_slots')
    .where({ doctor_id: doctorId, slot_date: slotDate, status: 'HELD' })
    .andWhere('held_until', '<=', trx.fn.now())
    .forUpdate()
    .select<{ id: string }[]>('id');

  for (const stale of staleSlots) {
    const holdingAppt = await trx('appointments')
      .where({ slot_id: stale.id, status: 'PENDING_PAYMENT' })
      .forUpdate()
      .first<{ id: string }>();

    if (holdingAppt) {
      const protectedPayment = await trx('payments')
        .where({ appointment_id: holdingAppt.id })
        .whereIn('status', ['AUTHORIZED', 'CAPTURED'])
        .first();

      if (protectedPayment) {
        continue;
      }

      await trx('appointments').where({ id: holdingAppt.id }).update({ status: 'EXPIRED' });
      await trx('appointment_status_history').insert({
        appointment_id: holdingAppt.id,
        from_status: 'PENDING_PAYMENT',
        to_status: 'EXPIRED',
        reason: 'Reservation hold expired',
      });
    }

    await trx('appointment_slots')
      .where({ id: stale.id })
      .update({
        status: 'AVAILABLE',
        held_until: null,
        held_by_patient_id: null,
        version: trx.raw('version + 1'),
      });
  }
}

export async function allocateSessionSlotInTrx(
  trx: Knex.Transaction,
  params: {
    doctorId: string;
    availabilityId: string;
    appointmentDate: string;
  },
): Promise<AllocatedSessionSlotResult> {
  // Lock parent doctor row to serialize concurrent session token allocations
  const doctor = await trx('doctors as d')
    .join('users as u', 'd.user_id', 'u.id')
    .where({ 'd.id': params.doctorId })
    .forUpdate()
    .select<{
      id: string;
      approval_status: string;
      is_accepting_bookings: boolean;
      consultation_fee_paise: number;
      consultation_duration_mins: number;
      timezone: string;
      user_is_active: boolean;
    }>(
      'd.id',
      'd.approval_status',
      'd.is_accepting_bookings',
      'd.consultation_fee_paise',
      'd.consultation_duration_mins',
      'd.timezone',
      'u.is_active as user_is_active',
    )
    .first();

  if (!doctor || doctor.approval_status !== 'APPROVED' || !doctor.user_is_active) {
    throw new BadRequestError('Doctor is not available for booking', 'DOCTOR_UNAVAILABLE');
  }

  if (!doctor.is_accepting_bookings) {
    throw new BadRequestError(
      'Doctor is currently not accepting new bookings',
      'BOOKINGS_PAUSED',
    );
  }

  const tz = doctor.timezone || 'Asia/Kolkata';
  const now = new Date();
  const localToday = getLocalDateString(now, tz);
  if (params.appointmentDate < localToday) {
    throw new BadRequestError('Cannot book an appointment date in the past', 'PAST_SLOT');
  }

  const rules = await trx<AvailabilityRecord>('doctor_availability')
    .where({ doctor_id: doctor.id, is_active: true })
    .forUpdate();

  const blocked = rules.some(
    (r) =>
      (r.schedule_type === 'BLOCKED_DATE' || r.schedule_type === 'HOLIDAY') &&
      String(r.specific_date).slice(0, 10) === params.appointmentDate,
  );
  if (blocked) {
    throw new ConflictError(
      'This date is blocked or marked as a holiday by the doctor',
      'DATE_BLOCKED',
    );
  }

  const sessions = buildSessionsForDateFromRules(rules, tz, params.appointmentDate, now);
  const targetSession = sessions.find((s) => s.availabilityId === params.availabilityId);
  if (!targetSession) {
    throw new BadRequestError(
      'Selected clinic session is unavailable or has already ended for this date',
      'SESSION_UNAVAILABLE',
    );
  }

  await reclaimExpiredHoldsInTrx(trx, doctor.id, params.appointmentDate);

  const sessionStartUtc = new Date(targetSession.startTimeUtc);
  const sessionEndUtc = new Date(targetSession.endTimeUtc);

  // Reuse an open pre-generated slot inside this session window if available,
  // otherwise allocate a dedicated unique token slot cleanly (unlimited OPD tokens).
  const existingAvailable = await trx('appointment_slots')
    .where({
      doctor_id: doctor.id,
      slot_date: params.appointmentDate,
      status: 'AVAILABLE',
    })
    .andWhere('start_time_utc', '>=', sessionStartUtc)
    .andWhere('start_time_utc', '<', sessionEndUtc)
    .orderBy('start_time_utc', 'asc')
    .forUpdate()
    .first<AllocatedSessionSlotResult['slot']>();

  if (existingAvailable) {
    return {
      slot: existingAvailable,
      session: targetSession,
      sessionStartUtc,
      sessionEndUtc,
      doctor,
    };
  }

  const existingStartRows = await trx('appointment_slots')
    .where({ doctor_id: doctor.id, slot_date: params.appointmentDate })
    .select<{ start_time_utc: Date | string }[]>('start_time_utc');

  const occupiedTimestamps = new Set(
    existingStartRows.map((r) => new Date(r.start_time_utc).getTime()),
  );

  let candidateMs = sessionStartUtc.getTime();
  const sessionEndMs = sessionEndUtc.getTime();
  while (occupiedTimestamps.has(candidateMs)) {
    candidateMs += 1000;
    if (candidateMs >= sessionEndMs) {
      // Sub-second fallback only if > 3600/hr tokens exist in one session
      candidateMs = sessionStartUtc.getTime();
      while (occupiedTimestamps.has(candidateMs)) {
        candidateMs += 1;
      }
      break;
    }
  }

  const slotEndMs = Math.max(candidateMs + 60_000, sessionEndMs);
  const [createdSlot] = await trx('appointment_slots')
    .insert({
      doctor_id: doctor.id,
      availability_id: targetSession.availabilityId,
      slot_date: params.appointmentDate,
      start_time_utc: new Date(candidateMs),
      end_time_utc: new Date(slotEndMs),
      status: 'AVAILABLE',
    })
    .returning('*');

  return {
    slot: createdSlot as AllocatedSessionSlotResult['slot'],
    session: targetSession,
    sessionStartUtc,
    sessionEndUtc,
    doctor,
  };
}
