import type { AvailabilityType, SlotStatus } from './enums';

export interface DoctorAvailabilityRule {
  id: string;
  doctorId: string;
  scheduleType: AvailabilityType;
  dayOfWeek: number | null;
  specificDate: string | null;
  startTime: string | null;
  endTime: string | null;
  breakStartTime: string | null;
  breakEndTime: string | null;
  slotDurationMins: number | null;
  maxAppointments: number | null;
  effectiveFrom: string | null;
  effectiveUntil: string | null;
  reason: string | null;
  isActive: boolean;
}

export interface AppointmentSlotItem {
  id: string;
  doctorId: string;
  availabilityId: string | null;
  slotDate: string;
  startTimeUtc: string;
  endTimeUtc: string;
  status: SlotStatus;
  heldUntil: string | null;
}

export interface PublicAvailableSlot {
  id: string;
  slotDate: string;
  startTimeUtc: string;
  endTimeUtc: string;
}

export interface PublicDoctorSession {
  availabilityId: string;
  date: string;
  scheduleType: AvailabilityType;
  startTime: string;
  endTime: string;
  startTimeUtc: string;
  endTimeUtc: string;
  label: string;
}

export interface DoctorCalendarDaySummary {
  date: string;
  availableCount: number;
  heldCount: number;
  bookedCount: number;
  blockedCount: number;
  isBlockedOrHoliday: boolean;
  blockReason: string | null;
  hasExtraHours: boolean;
  hasWeeklySchedule: boolean;
}

export interface DoctorCalendarMonthResponse {
  month: string;
  timezone: string;
  days: DoctorCalendarDaySummary[];
}

export interface GenerateSlotsResult {
  fromDate: string;
  toDate: string;
  createdCount: number;
  skippedCount: number;
}

export interface ScheduleMutationWarning {
  preservedBookedSlots: number;
  warning: string | null;
}
