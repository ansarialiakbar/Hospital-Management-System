import type { Knex } from 'knex';
import type {
  AppointmentSlotItem,
  CreateAvailabilityRuleInput,
  DoctorAvailabilityRule,
  DoctorCalendarDaySummary,
  DoctorCalendarMonthResponse,
  GenerateSlotsInput,
  GenerateSlotsResult,
  PublicAvailableSlot,
  PublicDoctorSession,
  ScheduleMutationWarning,
  UpdateAvailabilityRuleInput,
  UpdateSlotStatusInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import {
  addDaysToDateString,
  getDayOfWeekFromDateString,
  getLocalDateString,
  localWallClockToUtc,
  minutesToTimeString,
  timeStringToMinutes,
} from '../../utils/timezone';
import { doctorsRepository, type DoctorRecord } from '../doctors/doctors.repository';
import {
  availabilityRepository,
  mapAvailabilityToDto,
  mapSlotToDto,
  type AvailabilityRecord,
  type SlotRecord,
} from './availability.repository';

function normalizeDateStr(val: Date | string | null): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function datesOverlap(
  aFrom: string | null,
  aUntil: string | null,
  bFrom: string | null,
  bUntil: string | null,
): boolean {
  const startA = aFrom ?? '0000-01-01';
  const endA = aUntil ?? '9999-12-31';
  const startB = bFrom ?? '0000-01-01';
  const endB = bUntil ?? '9999-12-31';
  return startA <= endB && endA >= startB;
}

function timesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return (
    timeStringToMinutes(aStart) < timeStringToMinutes(bEnd) &&
    timeStringToMinutes(aEnd) > timeStringToMinutes(bStart)
  );
}

function ruleAppliesToDate(rule: AvailabilityRecord, dateStr: string, dayOfWeek: number): boolean {
  if (!rule.is_active) return false;
  if (rule.schedule_type === 'WEEKLY_RECURRING') {
    if (rule.day_of_week !== dayOfWeek) return false;
    const effFrom = normalizeDateStr(rule.effective_from);
    const effUntil = normalizeDateStr(rule.effective_until);
    if (effFrom && dateStr < effFrom) return false;
    if (effUntil && dateStr > effUntil) return false;
    return true;
  }
  return normalizeDateStr(rule.specific_date) === dateStr;
}

function getSessionLabel(scheduleType: AvailabilityRecord['schedule_type'], startTime: string): string {
  if (scheduleType === 'EXTRA_HOURS') {
    return 'Extra Hours Session';
  }
  const hour = Number(startTime.slice(0, 2));
  if (hour < 12) return 'Morning Session';
  if (hour < 17) return 'Afternoon Session';
  return 'Evening Session';
}

export function buildSessionsForDateFromRules(
  rules: AvailabilityRecord[],
  timezone: string,
  dateStr: string,
  now: Date = new Date(),
): PublicDoctorSession[] {
  const tz = timezone || 'Asia/Kolkata';
  const localToday = getLocalDateString(now, tz);
  if (dateStr < localToday) {
    return [];
  }

  const dow = getDayOfWeekFromDateString(dateStr);
  const blocked = rules.some(
    (r) =>
      r.is_active &&
      (r.schedule_type === 'BLOCKED_DATE' || r.schedule_type === 'HOLIDAY') &&
      ruleAppliesToDate(r, dateStr, dow),
  );
  if (blocked) {
    return [];
  }

  const sessions: PublicDoctorSession[] = [];
  for (const rule of rules) {
    if (rule.schedule_type !== 'WEEKLY_RECURRING' && rule.schedule_type !== 'EXTRA_HOURS') {
      continue;
    }
    if (!ruleAppliesToDate(rule, dateStr, dow)) {
      continue;
    }
    if (!rule.start_time || !rule.end_time) {
      continue;
    }

    const startTime = rule.start_time.slice(0, 5);
    const endTime = rule.end_time.slice(0, 5);
    const startUtc = localWallClockToUtc(dateStr, startTime, tz);
    const endUtc = localWallClockToUtc(dateStr, endTime, tz);

    if (endUtc <= now) {
      continue;
    }

    sessions.push({
      availabilityId: rule.id,
      date: dateStr,
      scheduleType: rule.schedule_type,
      startTime,
      endTime,
      startTimeUtc: startUtc.toISOString(),
      endTimeUtc: endUtc.toISOString(),
      label: getSessionLabel(rule.schedule_type, startTime),
    });
  }

  sessions.sort((a, b) => a.startTimeUtc.localeCompare(b.startTimeUtc));
  return sessions;
}

export class AvailabilityService {
  private async requireDoctor(userId: string): Promise<DoctorRecord> {
    const doctor = await doctorsRepository.findByUserId(userId);
    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }
    return doctor;
  }

  private async assertNoScheduleOverlap(
    doctorId: string,
    candidate: {
      idToExclude?: string;
      scheduleType: AvailabilityRecord['schedule_type'];
      dayOfWeek: number | null;
      specificDate: string | null;
      startTime: string | null;
      endTime: string | null;
      effectiveFrom: string | null;
      effectiveUntil: string | null;
      isActive: boolean;
    },
    trx: Knex.Transaction,
  ): Promise<void> {
    if (!candidate.isActive) return;

    const existingRules = await trx<AvailabilityRecord>('doctor_availability')
      .where({ doctor_id: doctorId, is_active: true })
      .forUpdate();

    const others = existingRules.filter((r) => r.id !== candidate.idToExclude);

    if (candidate.scheduleType === 'BLOCKED_DATE' || candidate.scheduleType === 'HOLIDAY') {
      const dupBlock = others.find(
        (r) =>
          (r.schedule_type === 'BLOCKED_DATE' || r.schedule_type === 'HOLIDAY') &&
          normalizeDateStr(r.specific_date) === candidate.specificDate,
      );
      if (dupBlock) {
        throw new ConflictError(
          `Date ${candidate.specificDate} already has an active block or holiday`,
          'DATE_ALREADY_BLOCKED',
        );
      }
      return;
    }

    if (!candidate.startTime || !candidate.endTime) return;

    if (candidate.scheduleType === 'WEEKLY_RECURRING') {
      for (const r of others) {
        if (
          r.schedule_type === 'WEEKLY_RECURRING' &&
          r.day_of_week === candidate.dayOfWeek &&
          r.start_time &&
          r.end_time &&
          datesOverlap(
            candidate.effectiveFrom,
            candidate.effectiveUntil,
            normalizeDateStr(r.effective_from),
            normalizeDateStr(r.effective_until),
          ) &&
          timesOverlap(candidate.startTime, candidate.endTime, r.start_time, r.end_time)
        ) {
          throw new ConflictError(
            'Weekly schedule overlaps with an existing working block on this day',
            'SCHEDULE_OVERLAP',
          );
        }
      }
      return;
    }

    if (candidate.scheduleType === 'EXTRA_HOURS' && candidate.specificDate) {
      const targetDate = candidate.specificDate;
      const targetDow = getDayOfWeekFromDateString(targetDate);

      const blocked = others.find(
        (r) =>
          (r.schedule_type === 'BLOCKED_DATE' || r.schedule_type === 'HOLIDAY') &&
          normalizeDateStr(r.specific_date) === targetDate,
      );
      if (blocked) {
        throw new ConflictError(
          `Cannot add extra hours on ${targetDate} because it is marked as ${blocked.schedule_type}`,
          'DATE_BLOCKED',
        );
      }

      for (const r of others) {
        if (
          (r.schedule_type === 'WEEKLY_RECURRING' || r.schedule_type === 'EXTRA_HOURS') &&
          ruleAppliesToDate(r, targetDate, targetDow) &&
          r.start_time &&
          r.end_time &&
          timesOverlap(candidate.startTime, candidate.endTime, r.start_time, r.end_time)
        ) {
          throw new ConflictError(
            `Extra hours on ${targetDate} overlap with existing schedule (${r.start_time.slice(0, 5)}–${r.end_time.slice(0, 5)})`,
            'SCHEDULE_OVERLAP',
          );
        }
      }
    }
  }

  private async generateSlotsInTrx(
    doctor: DoctorRecord,
    fromDate: string,
    toDate: string,
    trx: Knex.Transaction,
  ): Promise<GenerateSlotsResult> {
    const now = new Date();
    const localToday = getLocalDateString(now, doctor.timezone);

    if (toDate < localToday) {
      throw new BadRequestError('Cannot generate slots in the past', 'PAST_DATE');
    }

    const effectiveStart = fromDate < localToday ? localToday : fromDate;

    const rules = await trx<AvailabilityRecord>('doctor_availability')
      .where({ doctor_id: doctor.id, is_active: true })
      .orderBy('start_time', 'asc');

    const existingActiveRows = await trx('appointment_slots')
      .where({ doctor_id: doctor.id })
      .andWhere('slot_date', '>=', effectiveStart)
      .andWhere('slot_date', '<=', toDate)
      .whereIn('status', ['AVAILABLE', 'HELD', 'BOOKED'])
      .select<{ slot_date: Date | string; start_time_utc: Date }[]>(
        'slot_date',
        'start_time_utc',
      );

    const existingCountByDate = new Map<string, number>();
    const existingStarts = new Set<string>();
    for (const row of existingActiveRows) {
      const d = normalizeDateStr(row.slot_date) ?? '';
      existingCountByDate.set(d, (existingCountByDate.get(d) ?? 0) + 1);
      existingStarts.add(new Date(row.start_time_utc).toISOString());
    }

    const slotsToInsert: Array<{
      doctor_id: string;
      availability_id: string;
      slot_date: string;
      start_time_utc: Date;
      end_time_utc: Date;
      status: 'AVAILABLE';
    }> = [];

    let skippedCount = 0;

    for (let cursor = effectiveStart; cursor <= toDate; cursor = addDaysToDateString(cursor, 1)) {
      const dow = getDayOfWeekFromDateString(cursor);

      const isBlockedDay = rules.some(
        (r) =>
          (r.schedule_type === 'BLOCKED_DATE' || r.schedule_type === 'HOLIDAY') &&
          ruleAppliesToDate(r, cursor, dow),
      );
      if (isBlockedDay) {
        continue;
      }

      const workingRules = rules.filter(
        (r) =>
          (r.schedule_type === 'WEEKLY_RECURRING' || r.schedule_type === 'EXTRA_HOURS') &&
          ruleAppliesToDate(r, cursor, dow),
      );

      if (workingRules.length === 0) continue;

      const dailyCaps = workingRules
        .map((r) => r.max_appointments)
        .filter((v): v is number => v !== null && v > 0);
      const dailyMax = dailyCaps.length > 0 ? Math.min(...dailyCaps) : null;
      let currentCountForDay = existingCountByDate.get(cursor) ?? 0;

      for (const rule of workingRules) {
        if (!rule.start_time || !rule.end_time) continue;

        const duration = rule.slot_duration_mins ?? doctor.consultation_duration_mins;
        const startMins = timeStringToMinutes(rule.start_time);
        const endMins = timeStringToMinutes(rule.end_time);
        const breakStart = rule.break_start_time
          ? timeStringToMinutes(rule.break_start_time)
          : null;
        const breakEnd = rule.break_end_time ? timeStringToMinutes(rule.break_end_time) : null;

        for (let m = startMins; m + duration <= endMins; m += duration) {
          if (dailyMax !== null && currentCountForDay >= dailyMax) {
            skippedCount += 1;
            continue;
          }

          if (breakStart !== null && breakEnd !== null && m < breakEnd && m + duration > breakStart) {
            skippedCount += 1;
            continue;
          }

          const slotStartUtc = localWallClockToUtc(cursor, minutesToTimeString(m), doctor.timezone);
          const slotEndUtc = new Date(slotStartUtc.getTime() + duration * 60 * 1000);

          // Never create slots in the past
          if (slotStartUtc <= now) {
            skippedCount += 1;
            continue;
          }

          const startIso = slotStartUtc.toISOString();
          if (existingStarts.has(startIso)) {
            skippedCount += 1;
            continue;
          }

          existingStarts.add(startIso);
          currentCountForDay += 1;
          slotsToInsert.push({
            doctor_id: doctor.id,
            availability_id: rule.id,
            slot_date: cursor,
            start_time_utc: slotStartUtc,
            end_time_utc: slotEndUtc,
            status: 'AVAILABLE',
          });
        }
      }
    }

    if (slotsToInsert.length > 0) {
      await trx('appointment_slots')
        .insert(slotsToInsert)
        .onConflict(['doctor_id', 'start_time_utc'])
        .ignore();
    }

    return {
      fromDate: effectiveStart,
      toDate,
      createdCount: slotsToInsert.length,
      skippedCount,
    };
  }

  async listRules(userId: string): Promise<DoctorAvailabilityRule[]> {
    const doctor = await this.requireDoctor(userId);
    const rows = await availabilityRepository.listByDoctor(doctor.id);
    return rows.map(mapAvailabilityToDto);
  }

  async createRule(
    userId: string,
    input: CreateAvailabilityRuleInput,
  ): Promise<{ rule: DoctorAvailabilityRule } & ScheduleMutationWarning> {
    const doctor = await this.requireDoctor(userId);
    const localToday = getLocalDateString(new Date(), doctor.timezone);

    if (input.specificDate && input.specificDate < localToday) {
      throw new BadRequestError('Cannot schedule or block dates in the past', 'PAST_DATE');
    }

    return db.transaction(async (trx) => {
      await this.assertNoScheduleOverlap(
        doctor.id,
        {
          scheduleType: input.scheduleType,
          dayOfWeek: input.dayOfWeek ?? null,
          specificDate: input.specificDate ?? null,
          startTime: input.startTime ?? null,
          endTime: input.endTime ?? null,
          effectiveFrom: input.effectiveFrom ?? null,
          effectiveUntil: input.effectiveUntil ?? null,
          isActive: input.isActive,
        },
        trx,
      );

      const [created] = await trx<AvailabilityRecord>('doctor_availability')
        .insert({
          doctor_id: doctor.id,
          schedule_type: input.scheduleType,
          day_of_week: input.scheduleType === 'WEEKLY_RECURRING' ? input.dayOfWeek : null,
          specific_date: input.scheduleType === 'WEEKLY_RECURRING' ? null : input.specificDate,
          start_time:
            input.scheduleType === 'BLOCKED_DATE' || input.scheduleType === 'HOLIDAY'
              ? null
              : input.startTime,
          end_time:
            input.scheduleType === 'BLOCKED_DATE' || input.scheduleType === 'HOLIDAY'
              ? null
              : input.endTime,
          break_start_time: input.breakStartTime ?? null,
          break_end_time: input.breakEndTime ?? null,
          slot_duration_mins: input.slotDurationMins ?? null,
          max_appointments: input.maxAppointments ?? null,
          effective_from: input.effectiveFrom ?? null,
          effective_until: input.effectiveUntil ?? null,
          reason: input.reason ?? null,
          is_active: input.isActive,
        })
        .returning('*');

      if (!created) {
        throw new Error('Failed to create availability rule');
      }

      let preservedBookedSlots = 0;
      let warning: string | null = null;

      if (
        (input.scheduleType === 'BLOCKED_DATE' || input.scheduleType === 'HOLIDAY') &&
        input.specificDate
      ) {
        // Block ONLY unbooked AVAILABLE future slots; preserve existing BOOKED/HELD slots
        await trx('appointment_slots')
          .where({
            doctor_id: doctor.id,
            slot_date: input.specificDate,
            status: 'AVAILABLE',
          })
          .andWhere('start_time_utc', '>', trx.fn.now())
          .update({ status: 'BLOCKED', version: trx.raw('version + 1') });

        const bookedRow = await trx('appointment_slots')
          .where({ doctor_id: doctor.id, slot_date: input.specificDate })
          .whereIn('status', ['BOOKED', 'HELD'])
          .count<{ total: string }>('id as total')
          .first();
        preservedBookedSlots = Number(bookedRow?.total ?? 0);

        if (preservedBookedSlots > 0) {
          warning = `${preservedBookedSlots} existing booked/held appointment(s) on ${input.specificDate} were preserved and not silently deleted.`;
        }
      } else if (input.isActive) {
        const horizonEnd = input.specificDate ?? addDaysToDateString(localToday, 30);
        const horizonStart = input.specificDate ?? localToday;
        await this.generateSlotsInTrx(doctor, horizonStart, horizonEnd, trx);
      }

      return {
        rule: mapAvailabilityToDto(created),
        preservedBookedSlots,
        warning,
      };
    });
  }

  async updateRule(
    userId: string,
    ruleId: string,
    input: UpdateAvailabilityRuleInput,
  ): Promise<{ rule: DoctorAvailabilityRule } & ScheduleMutationWarning> {
    const doctor = await this.requireDoctor(userId);
    const localToday = getLocalDateString(new Date(), doctor.timezone);

    return db.transaction(async (trx) => {
      const existing = await availabilityRepository.findByIdForDoctor(
        doctor.id,
        ruleId,
        trx,
        true,
      );
      if (!existing) {
        throw new NotFoundError('Availability schedule rule not found');
      }

      const existingDate = normalizeDateStr(existing.specific_date);
      if (existingDate && existingDate < localToday) {
        throw new BadRequestError('Cannot edit schedules for past dates', 'PAST_DATE');
      }

      const isBlockType =
        existing.schedule_type === 'BLOCKED_DATE' || existing.schedule_type === 'HOLIDAY';

      const mergedStart = isBlockType ? null : (input.startTime ?? existing.start_time);
      const mergedEnd = isBlockType ? null : (input.endTime ?? existing.end_time);
      const mergedBreakStart =
        input.breakStartTime !== undefined ? input.breakStartTime : existing.break_start_time;
      const mergedBreakEnd =
        input.breakEndTime !== undefined ? input.breakEndTime : existing.break_end_time;
      const mergedEffFrom =
        input.effectiveFrom !== undefined
          ? input.effectiveFrom
          : normalizeDateStr(existing.effective_from);
      const mergedEffUntil =
        input.effectiveUntil !== undefined
          ? input.effectiveUntil
          : normalizeDateStr(existing.effective_until);
      const mergedIsActive = input.isActive !== undefined ? input.isActive : existing.is_active;

      if (!isBlockType && mergedStart && mergedEnd) {
        if (timeStringToMinutes(mergedEnd) <= timeStringToMinutes(mergedStart)) {
          throw new BadRequestError('End time must be after start time', 'INVALID_TIME_RANGE');
        }
        if (Boolean(mergedBreakStart) !== Boolean(mergedBreakEnd)) {
          throw new BadRequestError(
            'Provide both break start and break end times',
            'INVALID_BREAK_TIME',
          );
        }
        if (mergedBreakStart && mergedBreakEnd) {
          if (
            timeStringToMinutes(mergedBreakEnd) <= timeStringToMinutes(mergedBreakStart) ||
            timeStringToMinutes(mergedBreakStart) < timeStringToMinutes(mergedStart) ||
            timeStringToMinutes(mergedBreakEnd) > timeStringToMinutes(mergedEnd)
          ) {
            throw new BadRequestError(
              'Break must fall inside working hours',
              'INVALID_BREAK_TIME',
            );
          }
        }
      }

      await this.assertNoScheduleOverlap(
        doctor.id,
        {
          idToExclude: existing.id,
          scheduleType: existing.schedule_type,
          dayOfWeek: existing.day_of_week,
          specificDate: existingDate,
          startTime: mergedStart,
          endTime: mergedEnd,
          effectiveFrom: mergedEffFrom,
          effectiveUntil: mergedEffUntil,
          isActive: mergedIsActive,
        },
        trx,
      );

      const [updated] = await trx<AvailabilityRecord>('doctor_availability')
        .where({ id: existing.id })
        .update({
          start_time: mergedStart,
          end_time: mergedEnd,
          break_start_time: isBlockType ? null : mergedBreakStart,
          break_end_time: isBlockType ? null : mergedBreakEnd,
          slot_duration_mins:
            input.slotDurationMins !== undefined
              ? input.slotDurationMins
              : existing.slot_duration_mins,
          max_appointments:
            input.maxAppointments !== undefined
              ? input.maxAppointments
              : existing.max_appointments,
          effective_from: mergedEffFrom,
          effective_until: mergedEffUntil,
          reason: input.reason !== undefined ? input.reason : existing.reason,
          is_active: mergedIsActive,
        })
        .returning('*');

      if (!updated) {
        throw new NotFoundError('Availability schedule rule not found');
      }

      // Remove only future unbooked AVAILABLE slots generated by this rule; never touch BOOKED/HELD slots
      await trx('appointment_slots')
        .where({ availability_id: existing.id, status: 'AVAILABLE' })
        .andWhere('start_time_utc', '>', trx.fn.now())
        .delete();

      const bookedRow = await trx('appointment_slots')
        .where({ availability_id: existing.id })
        .whereIn('status', ['BOOKED', 'HELD'])
        .andWhere('start_time_utc', '>', trx.fn.now())
        .count<{ total: string }>('id as total')
        .first();
      const preservedBookedSlots = Number(bookedRow?.total ?? 0);

      if (!isBlockType && mergedIsActive) {
        const horizonStart = existingDate ?? localToday;
        const horizonEnd = existingDate ?? addDaysToDateString(localToday, 30);
        await this.generateSlotsInTrx(doctor, horizonStart, horizonEnd, trx);
      }

      return {
        rule: mapAvailabilityToDto(updated),
        preservedBookedSlots,
        warning:
          preservedBookedSlots > 0
            ? `${preservedBookedSlots} future booked/held slot(s) were preserved.`
            : null,
      };
    });
  }

  async deleteRule(
    userId: string,
    ruleId: string,
  ): Promise<{ deleted: true } & ScheduleMutationWarning> {
    const doctor = await this.requireDoctor(userId);
    const localToday = getLocalDateString(new Date(), doctor.timezone);

    return db.transaction(async (trx) => {
      const existing = await availabilityRepository.findByIdForDoctor(
        doctor.id,
        ruleId,
        trx,
        true,
      );
      if (!existing) {
        throw new NotFoundError('Availability schedule rule not found');
      }

      const existingDate = normalizeDateStr(existing.specific_date);
      if (existingDate && existingDate < localToday) {
        throw new BadRequestError('Cannot delete schedules for past dates', 'PAST_DATE');
      }

      // Count & preserve any BOOKED / HELD slots
      const bookedRow = await trx('appointment_slots')
        .where({ availability_id: existing.id })
        .whereIn('status', ['BOOKED', 'HELD'])
        .andWhere('start_time_utc', '>', trx.fn.now())
        .count<{ total: string }>('id as total')
        .first();
      const preservedBookedSlots = Number(bookedRow?.total ?? 0);

      // Delete only future AVAILABLE slots tied to this rule
      await trx('appointment_slots')
        .where({ availability_id: existing.id, status: 'AVAILABLE' })
        .andWhere('start_time_utc', '>', trx.fn.now())
        .delete();

      // Detach any remaining booked/past slots cleanly
      await trx('appointment_slots')
        .where({ availability_id: existing.id })
        .update({ availability_id: null });

      await trx('doctor_availability').where({ id: existing.id }).delete();

      // If removing a BLOCKED_DATE/HOLIDAY, restore future BLOCKED slots on that date back to AVAILABLE if no other block covers it
      if (
        (existing.schedule_type === 'BLOCKED_DATE' || existing.schedule_type === 'HOLIDAY') &&
        existingDate
      ) {
        const anotherBlock = await trx('doctor_availability')
          .where({ doctor_id: doctor.id, specific_date: existingDate, is_active: true })
          .whereIn('schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
          .first();

        if (!anotherBlock) {
          await trx('appointment_slots')
            .where({ doctor_id: doctor.id, slot_date: existingDate, status: 'BLOCKED' })
            .andWhere('start_time_utc', '>', trx.fn.now())
            .update({ status: 'AVAILABLE', version: trx.raw('version + 1') });
        }
      }

      return {
        deleted: true as const,
        preservedBookedSlots,
        warning:
          preservedBookedSlots > 0
            ? `${preservedBookedSlots} future booked/held appointment(s) remain intact.`
            : null,
      };
    });
  }

  async generateSlots(userId: string, input: GenerateSlotsInput): Promise<GenerateSlotsResult> {
    const doctor = await this.requireDoctor(userId);
    const maxAllowedEnd = addDaysToDateString(input.fromDate, 90);
    if (input.toDate > maxAllowedEnd) {
      throw new BadRequestError(
        'Slots can be generated for up to 90 days at a time',
        'DATE_RANGE_TOO_LARGE',
      );
    }

    return db.transaction((trx) =>
      this.generateSlotsInTrx(doctor, input.fromDate, input.toDate, trx),
    );
  }

  async getCalendarMonth(userId: string, month: string): Promise<DoctorCalendarMonthResponse> {
    const doctor = await this.requireDoctor(userId);
    const [yearNum, monthNum] = month.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(yearNum ?? 2026, monthNum ?? 1, 0)).getUTCDate();
    const fromDate = `${month}-01`;
    const toDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;

    const [rules, slots] = await Promise.all([
      availabilityRepository.listByDoctor(doctor.id),
      availabilityRepository.listSlotsByDateRange(doctor.id, fromDate, toDate),
    ]);

    const slotsByDate = new Map<string, SlotRecord[]>();
    for (const s of slots) {
      const key = normalizeDateStr(s.slot_date) ?? '';
      const arr = slotsByDate.get(key) ?? [];
      arr.push(s);
      slotsByDate.set(key, arr);
    }

    const days: DoctorCalendarDaySummary[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${month}-${String(day).padStart(2, '0')}`;
      const dow = getDayOfWeekFromDateString(dateStr);
      const daySlots = slotsByDate.get(dateStr) ?? [];

      const blockRule = rules.find(
        (r) =>
          (r.schedule_type === 'BLOCKED_DATE' || r.schedule_type === 'HOLIDAY') &&
          ruleAppliesToDate(r, dateStr, dow),
      );
      const hasExtraHours = rules.some(
        (r) => r.schedule_type === 'EXTRA_HOURS' && ruleAppliesToDate(r, dateStr, dow),
      );
      const hasWeeklySchedule = rules.some(
        (r) => r.schedule_type === 'WEEKLY_RECURRING' && ruleAppliesToDate(r, dateStr, dow),
      );

      days.push({
        date: dateStr,
        availableCount: daySlots.filter((s) => s.status === 'AVAILABLE').length,
        heldCount: daySlots.filter((s) => s.status === 'HELD').length,
        bookedCount: daySlots.filter((s) => s.status === 'BOOKED').length,
        blockedCount: daySlots.filter((s) => s.status === 'BLOCKED').length,
        isBlockedOrHoliday: Boolean(blockRule),
        blockReason: blockRule?.reason ?? blockRule?.schedule_type ?? null,
        hasExtraHours,
        hasWeeklySchedule,
      });
    }

    return {
      month,
      timezone: doctor.timezone,
      days,
    };
  }

  async getDaySlots(userId: string, date: string): Promise<AppointmentSlotItem[]> {
    const doctor = await this.requireDoctor(userId);
    const rows = await availabilityRepository.listSlotsForDate(doctor.id, date);
    return rows.map(mapSlotToDto);
  }

  async updateSlotStatus(
    userId: string,
    slotId: string,
    input: UpdateSlotStatusInput,
  ): Promise<AppointmentSlotItem> {
    const doctor = await this.requireDoctor(userId);

    return db.transaction(async (trx) => {
      const slot = await trx<SlotRecord>('appointment_slots')
        .where({ id: slotId, doctor_id: doctor.id })
        .forUpdate()
        .first();

      if (!slot) {
        throw new NotFoundError('Slot not found');
      }
      if (slot.status === 'BOOKED' || slot.status === 'HELD') {
        throw new ConflictError(
          `Cannot manually change a slot that is currently ${slot.status}`,
          'SLOT_IN_USE',
        );
      }
      if (new Date(slot.start_time_utc) <= new Date()) {
        throw new BadRequestError('Cannot modify a slot in the past', 'PAST_SLOT');
      }

      const [updated] = await trx<SlotRecord>('appointment_slots')
        .where({ id: slotId })
        .update({
          status: input.status,
          version: trx.raw('version + 1'),
        })
        .returning('*');

      if (!updated) {
        throw new NotFoundError('Slot not found');
      }
      return mapSlotToDto(updated);
    });
  }

  async listPublicSlotsForDoctor(
    idOrSlug: string,
    date: string,
  ): Promise<PublicAvailableSlot[]> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idOrSlug,
      );

    const doctor = await db('doctors as d')
      .join('users as u', 'd.user_id', 'u.id')
      .where(isUuid ? { 'd.id': idOrSlug } : { 'd.slug': idOrSlug })
      .andWhere({ 'd.approval_status': 'APPROVED', 'u.is_active': true })
      .select<DoctorRecord>('d.*')
      .first();

    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }

    if (!doctor.is_accepting_bookings) {
      return [];
    }

    const localToday = getLocalDateString(new Date(), doctor.timezone);
    if (date < localToday) {
      return [];
    }

    const blockedRule = await db('doctor_availability')
      .where({ doctor_id: doctor.id, specific_date: date, is_active: true })
      .whereIn('schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
      .first();

    if (blockedRule) {
      return [];
    }

    return availabilityRepository.listPublicAvailableSlots(doctor.id, date);
  }

  async listPublicSessionsForDoctor(
    idOrSlug: string,
    date: string,
  ): Promise<PublicDoctorSession[]> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idOrSlug,
      );

    const doctor = await db('doctors as d')
      .join('users as u', 'd.user_id', 'u.id')
      .where(isUuid ? { 'd.id': idOrSlug } : { 'd.slug': idOrSlug })
      .andWhere({ 'd.approval_status': 'APPROVED', 'u.is_active': true })
      .select<DoctorRecord>('d.*')
      .first();

    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }

    if (!doctor.is_accepting_bookings) {
      return [];
    }

    const rules = await availabilityRepository.listByDoctor(doctor.id);
    return buildSessionsForDateFromRules(rules, doctor.timezone, date);
  }
}

export const availabilityService = new AvailabilityService();
