import type { Knex } from 'knex';
import type {
  AppointmentSlotItem,
  AvailabilityType,
  DoctorAvailabilityRule,
  PublicAvailableSlot,
  SlotStatus,
} from '@hms/shared';
import { db } from '../../config/db';

export interface AvailabilityRecord {
  id: string;
  doctor_id: string;
  schedule_type: AvailabilityType;
  day_of_week: number | null;
  specific_date: Date | string | null;
  start_time: string | null;
  end_time: string | null;
  break_start_time: string | null;
  break_end_time: string | null;
  slot_duration_mins: number | null;
  max_appointments: number | null;
  effective_from: Date | string | null;
  effective_until: Date | string | null;
  reason: string | null;
  is_active: boolean;
}

export interface SlotRecord {
  id: string;
  doctor_id: string;
  availability_id: string | null;
  slot_date: Date | string;
  start_time_utc: Date;
  end_time_utc: Date;
  status: SlotStatus;
  held_until: Date | null;
  held_by_patient_id: string | null;
  version: number;
}

function normalizeDate(val: Date | string | null): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function normalizeTime(val: string | null): string | null {
  if (!val) return null;
  return val.slice(0, 5);
}

export function mapAvailabilityToDto(row: AvailabilityRecord): DoctorAvailabilityRule {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    scheduleType: row.schedule_type,
    dayOfWeek: row.day_of_week,
    specificDate: normalizeDate(row.specific_date),
    startTime: normalizeTime(row.start_time),
    endTime: normalizeTime(row.end_time),
    breakStartTime: normalizeTime(row.break_start_time),
    breakEndTime: normalizeTime(row.break_end_time),
    slotDurationMins: row.slot_duration_mins,
    maxAppointments: row.max_appointments,
    effectiveFrom: normalizeDate(row.effective_from),
    effectiveUntil: normalizeDate(row.effective_until),
    reason: row.reason,
    isActive: row.is_active,
  };
}

export function mapSlotToDto(row: SlotRecord): AppointmentSlotItem {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    availabilityId: row.availability_id,
    slotDate: normalizeDate(row.slot_date) ?? '',
    startTimeUtc: new Date(row.start_time_utc).toISOString(),
    endTimeUtc: new Date(row.end_time_utc).toISOString(),
    status: row.status,
    heldUntil: row.held_until ? new Date(row.held_until).toISOString() : null,
  };
}

export class AvailabilityRepository {
  async listByDoctor(
    doctorId: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<AvailabilityRecord[]> {
    return trx<AvailabilityRecord>('doctor_availability')
      .where({ doctor_id: doctorId })
      .orderBy('schedule_type', 'asc')
      .orderBy('day_of_week', 'asc')
      .orderBy('specific_date', 'asc')
      .orderBy('start_time', 'asc');
  }

  async findByIdForDoctor(
    doctorId: string,
    ruleId: string,
    trx: Knex | Knex.Transaction = db,
    forUpdate = false,
  ): Promise<AvailabilityRecord | undefined> {
    const query = trx<AvailabilityRecord>('doctor_availability').where({
      id: ruleId,
      doctor_id: doctorId,
    });
    if (forUpdate) {
      query.forUpdate();
    }
    return query.first();
  }

  async listSlotsByDateRange(
    doctorId: string,
    fromDate: string,
    toDate: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<SlotRecord[]> {
    return trx<SlotRecord>('appointment_slots')
      .where({ doctor_id: doctorId })
      .andWhere('slot_date', '>=', fromDate)
      .andWhere('slot_date', '<=', toDate)
      .orderBy('start_time_utc', 'asc');
  }

  async listSlotsForDate(
    doctorId: string,
    slotDate: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<SlotRecord[]> {
    return trx<SlotRecord>('appointment_slots')
      .where({ doctor_id: doctorId, slot_date: slotDate })
      .orderBy('start_time_utc', 'asc');
  }

  async listPublicAvailableSlots(
    doctorId: string,
    slotDate: string,
  ): Promise<PublicAvailableSlot[]> {
    const rows = await db<SlotRecord>('appointment_slots')
      .where({
        doctor_id: doctorId,
        slot_date: slotDate,
        status: 'AVAILABLE',
      })
      .andWhere('start_time_utc', '>', db.fn.now())
      .select('id', 'slot_date', 'start_time_utc', 'end_time_utc')
      .orderBy('start_time_utc', 'asc');

    return rows.map((row) => ({
      id: row.id,
      slotDate: normalizeDate(row.slot_date) ?? slotDate,
      startTimeUtc: new Date(row.start_time_utc).toISOString(),
      endTimeUtc: new Date(row.end_time_utc).toISOString(),
    }));
  }
}

export const availabilityRepository = new AvailabilityRepository();
