import { describe, expect, it } from 'vitest';
import { createAvailabilityRuleSchema, generateSlotsSchema } from '@hms/shared';
import {
  addDaysToDateString,
  getDayOfWeekFromDateString,
  localWallClockToUtc,
} from '../../src/utils/timezone';

describe('Timezone Conversion Utilities', () => {
  it('converts Asia/Kolkata wall clock times accurately to UTC', () => {
    const utc = localWallClockToUtc('2026-12-20', '09:00', 'Asia/Kolkata');
    expect(utc.toISOString()).toBe('2026-12-20T03:30:00.000Z');
  });

  it('handles DST transitions accurately in America/New_York', () => {
    // Winter (EST = UTC-5)
    const winter = localWallClockToUtc('2026-01-15', '09:00', 'America/New_York');
    expect(winter.toISOString()).toBe('2026-01-15T14:00:00.000Z');

    // Summer (EDT = UTC-4)
    const summer = localWallClockToUtc('2026-07-15', '09:00', 'America/New_York');
    expect(summer.toISOString()).toBe('2026-07-15T13:00:00.000Z');
  });

  it('computes calendar day arithmetic and day-of-week consistently', () => {
    expect(addDaysToDateString('2026-12-31', 1)).toBe('2027-01-01');
    expect(getDayOfWeekFromDateString('2026-12-20')).toBe(0); // Sunday
  });
});

describe('Availability Validation Schemas', () => {
  it('rejects break intervals outside working hours', () => {
    const res = createAvailabilityRuleSchema.safeParse({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '17:00',
      breakStartTime: '16:30',
      breakEndTime: '17:30',
    });
    expect(res.success).toBe(false);
  });

  it('rejects weekly schedules without dayOfWeek and holidays without specificDate', () => {
    expect(
      createAvailabilityRuleSchema.safeParse({
        scheduleType: 'WEEKLY_RECURRING',
        startTime: '09:00',
        endTime: '12:00',
      }).success,
    ).toBe(false);

    expect(
      createAvailabilityRuleSchema.safeParse({
        scheduleType: 'HOLIDAY',
        reason: 'Leave',
      }).success,
    ).toBe(false);
  });

  it('validates slot generation date ordering', () => {
    expect(
      generateSlotsSchema.safeParse({
        fromDate: '2026-12-25',
        toDate: '2026-12-20',
      }).success,
    ).toBe(false);

    expect(
      generateSlotsSchema.safeParse({
        fromDate: '2026-12-20',
        toDate: '2026-12-25',
      }).success,
    ).toBe(true);
  });
});
