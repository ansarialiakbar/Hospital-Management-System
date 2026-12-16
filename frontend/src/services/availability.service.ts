import type {
  AppointmentSlotItem,
  CreateAvailabilityRuleInput,
  DoctorAvailabilityRule,
  DoctorCalendarMonthResponse,
  GenerateSlotsInput,
  GenerateSlotsResult,
  ScheduleMutationWarning,
  UpdateAvailabilityRuleInput,
  UpdateSlotStatusInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const availabilityService = {
  listRules() {
    return apiFetch<DoctorAvailabilityRule[]>('/availability');
  },
  createRule(input: CreateAvailabilityRuleInput) {
    return apiFetch<{ rule: DoctorAvailabilityRule } & ScheduleMutationWarning>('/availability', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateRule(ruleId: string, input: UpdateAvailabilityRuleInput) {
    return apiFetch<{ rule: DoctorAvailabilityRule } & ScheduleMutationWarning>(
      `/availability/${ruleId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
  },
  deleteRule(ruleId: string) {
    return apiFetch<{ deleted: true } & ScheduleMutationWarning>(`/availability/${ruleId}`, {
      method: 'DELETE',
    });
  },
  generateSlots(input: GenerateSlotsInput) {
    return apiFetch<GenerateSlotsResult>('/availability/generate-slots', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  getCalendarMonth(month: string) {
    return apiFetch<DoctorCalendarMonthResponse>(
      `/availability/calendar?month=${encodeURIComponent(month)}`,
    );
  },
  getDaySlots(date: string) {
    return apiFetch<AppointmentSlotItem[]>(
      `/availability/slots?date=${encodeURIComponent(date)}`,
    );
  },
  updateSlotStatus(slotId: string, input: UpdateSlotStatusInput) {
    return apiFetch<AppointmentSlotItem>(`/availability/slots/${slotId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
};
