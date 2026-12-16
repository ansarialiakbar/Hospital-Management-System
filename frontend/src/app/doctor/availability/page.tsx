'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, Edit3, Plus, Trash2 } from 'lucide-react';
import type {
  AppointmentSlotItem,
  DoctorAvailabilityRule,
  DoctorCalendarMonthResponse,
} from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentTimeRange } from '@/lib/format';
import { availabilityService } from '@/services/availability.service';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function addDaysIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10);
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default function DoctorAvailabilityPage() {
  const toast = useToast();

  const [rules, setRules] = useState<DoctorAvailabilityRule[]>([]);
  const [month, setMonth] = useState('');
  const [calendar, setCalendar] = useState<DoctorCalendarMonthResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [daySlots, setDaySlots] = useState<AppointmentSlotItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  // Weekly recurring form
  const [dayOfWeek, setDayOfWeek] = useState('1');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [breakStartTime, setBreakStartTime] = useState('13:00');
  const [breakEndTime, setBreakEndTime] = useState('14:00');
  const [slotDurationMins, setSlotDurationMins] = useState('15');
  const [maxAppointments, setMaxAppointments] = useState('');
  const [isCreatingWeekly, setIsCreatingWeekly] = useState(false);

  // Exception (extra hours / block / holiday) form
  const [exceptionType, setExceptionType] = useState<'EXTRA_HOURS' | 'BLOCKED_DATE' | 'HOLIDAY'>(
    'HOLIDAY',
  );
  const [exceptionDate, setExceptionDate] = useState('');
  const [excStartTime, setExcStartTime] = useState('18:00');
  const [excEndTime, setExcEndTime] = useState('20:00');
  const [excDuration, setExcDuration] = useState('15');
  const [excMaxAppts, setExcMaxAppts] = useState('');
  const [excReason, setExcReason] = useState('');
  const [isCreatingException, setIsCreatingException] = useState(false);

  // Slot generation range
  const [genFromDate, setGenFromDate] = useState('');
  const [genToDate, setGenToDate] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  // Edit rule modal
  const [editingRule, setEditingRule] = useState<DoctorAvailabilityRule | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editBreakStart, setEditBreakStart] = useState('');
  const [editBreakEnd, setEditBreakEnd] = useState('');
  const [editDuration, setEditDuration] = useState('');
  const [editMaxAppts, setEditMaxAppts] = useState('');
  const [editReason, setEditReason] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setMonth(today.slice(0, 7));
    setSelectedDate(today);
    setExceptionDate(addDaysIso(today, 1));
    setGenFromDate(today);
    setGenToDate(addDaysIso(today, 30));
  }, []);

  const loadRulesAndCalendar = useCallback(async () => {
    if (!month) return;
    setIsLoading(true);
    try {
      const [rulesList, cal] = await Promise.all([
        availabilityService.listRules(),
        availabilityService.getCalendarMonth(month),
      ]);
      setRules(rulesList);
      setCalendar(cal);
    } catch (err) {
      toast.error(
        'Failed to load schedule',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again',
      );
    } finally {
      setIsLoading(false);
    }
  }, [month, toast]);

  const loadDaySlots = useCallback(
    async (dateStr: string) => {
      if (!dateStr) return;
      setIsLoadingSlots(true);
      try {
        const list = await availabilityService.getDaySlots(dateStr);
        setDaySlots(list);
      } catch (err) {
        toast.error(
          'Failed to load slots',
          err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again',
        );
      } finally {
        setIsLoadingSlots(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void loadRulesAndCalendar();
  }, [loadRulesAndCalendar]);

  useEffect(() => {
    if (selectedDate) {
      void loadDaySlots(selectedDate);
    }
  }, [selectedDate, loadDaySlots]);

  const handleCreateWeekly = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingWeekly(true);
    try {
      const res = await availabilityService.createRule({
        scheduleType: 'WEEKLY_RECURRING',
        dayOfWeek: Number(dayOfWeek),
        startTime,
        endTime,
        breakStartTime: breakStartTime || null,
        breakEndTime: breakEndTime || null,
        slotDurationMins: slotDurationMins ? Number(slotDurationMins) : null,
        maxAppointments: maxAppointments ? Number(maxAppointments) : null,
        isActive: true,
      });
      toast.success('Weekly schedule added & slots generated', res.warning ?? undefined);
      await loadRulesAndCalendar();
      if (selectedDate) await loadDaySlots(selectedDate);
    } catch (err) {
      toast.error(
        'Could not add weekly schedule',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Invalid schedule',
      );
    } finally {
      setIsCreatingWeekly(false);
    }
  };

  const handleCreateException = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingException(true);
    try {
      const isExtra = exceptionType === 'EXTRA_HOURS';
      const res = await availabilityService.createRule({
        scheduleType: exceptionType,
        specificDate: exceptionDate,
        startTime: isExtra ? excStartTime : null,
        endTime: isExtra ? excEndTime : null,
        slotDurationMins: isExtra && excDuration ? Number(excDuration) : null,
        maxAppointments: isExtra && excMaxAppts ? Number(excMaxAppts) : null,
        reason: excReason.trim() || null,
        isActive: true,
      });
      if (res.warning) {
        toast.info('Schedule saved with preserved bookings', res.warning);
      } else {
        toast.success('Schedule exception saved');
      }
      setExcReason('');
      await loadRulesAndCalendar();
      if (selectedDate) await loadDaySlots(selectedDate);
    } catch (err) {
      toast.error(
        'Could not save exception',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Invalid schedule',
      );
    } finally {
      setIsCreatingException(false);
    }
  };

  const openEditModal = (rule: DoctorAvailabilityRule) => {
    setEditingRule(rule);
    setEditStart(rule.startTime ?? '');
    setEditEnd(rule.endTime ?? '');
    setEditBreakStart(rule.breakStartTime ?? '');
    setEditBreakEnd(rule.breakEndTime ?? '');
    setEditDuration(rule.slotDurationMins ? String(rule.slotDurationMins) : '');
    setEditMaxAppts(rule.maxAppointments ? String(rule.maxAppointments) : '');
    setEditReason(rule.reason ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule) return;
    setIsSavingEdit(true);
    try {
      const isBlock =
        editingRule.scheduleType === 'BLOCKED_DATE' || editingRule.scheduleType === 'HOLIDAY';
      const res = await availabilityService.updateRule(editingRule.id, {
        startTime: isBlock ? undefined : editStart || undefined,
        endTime: isBlock ? undefined : editEnd || undefined,
        breakStartTime: isBlock ? null : editBreakStart || null,
        breakEndTime: isBlock ? null : editBreakEnd || null,
        slotDurationMins: isBlock ? null : editDuration ? Number(editDuration) : null,
        maxAppointments: isBlock ? null : editMaxAppts ? Number(editMaxAppts) : null,
        reason: editReason.trim() || null,
      });
      toast.success('Schedule updated', res.warning ?? undefined);
      setEditingRule(null);
      await loadRulesAndCalendar();
      if (selectedDate) await loadDaySlots(selectedDate);
    } catch (err) {
      toast.error(
        'Failed to update schedule',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again',
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      const res = await availabilityService.deleteRule(ruleId);
      if (res.warning) {
        toast.info('Schedule removed (bookings preserved)', res.warning);
      } else {
        toast.success('Schedule removed');
      }
      await loadRulesAndCalendar();
      if (selectedDate) await loadDaySlots(selectedDate);
    } catch (err) {
      toast.error(
        'Could not delete schedule',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again',
      );
    }
  };

  const handleGenerateSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsGenerating(true);
    try {
      const res = await availabilityService.generateSlots({
        fromDate: genFromDate,
        toDate: genToDate,
      });
      toast.success(
        `Generated ${res.createdCount} slot(s)`,
        `${res.skippedCount} existing/break/past slot(s) skipped.`,
      );
      await loadRulesAndCalendar();
      if (selectedDate) await loadDaySlots(selectedDate);
    } catch (err) {
      toast.error(
        'Slot generation failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleSlot = async (slot: AppointmentSlotItem) => {
    const nextStatus = slot.status === 'BLOCKED' ? 'AVAILABLE' : 'BLOCKED';
    try {
      await availabilityService.updateSlotStatus(slot.id, { status: nextStatus });
      toast.success(`Slot marked ${nextStatus}`);
      await Promise.all([loadRulesAndCalendar(), loadDaySlots(selectedDate)]);
    } catch (err) {
      toast.error(
        'Could not update slot',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again',
      );
    }
  };

  const weeklyRules = rules.filter((r) => r.scheduleType === 'WEEKLY_RECURRING');
  const exceptionRules = rules.filter((r) => r.scheduleType !== 'WEEKLY_RECURRING');

  const firstDayOffset =
    calendar && calendar.days[0]
      ? new Date(`${calendar.days[0].date}T00:00:00Z`).getUTCDay()
      : 0;

  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title="Availability & Schedule Management"
        subtitle="Configure weekly working hours, breaks, extra hours, holidays, and inspect your slot calendar."
      >
        <div className="space-y-8">
          {/* Calendar + Day Slot Inspector */}
          <section className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <CalendarIcon className="h-5 w-5 text-teal-700" />
                  Schedule Calendar {month ? `(${month})` : ''}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => month && setMonth(shiftMonth(month, -1))}
                    className="rounded-lg border border-slate-300 p-1.5 hover:bg-slate-50"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => month && setMonth(shiftMonth(month, 1))}
                    className="rounded-lg border border-slate-300 p-1.5 hover:bg-slate-50"
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {isLoading || !calendar ? (
                <div className="h-72 animate-pulse rounded-xl bg-slate-100" />
              ) : (
                <>
                  <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-slate-500">
                    {DAY_SHORT.map((d) => (
                      <div key={d} className="py-1">
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="mt-1 grid grid-cols-7 gap-1.5">
                    {Array.from({ length: firstDayOffset }).map((_, idx) => (
                      <div key={`empty-${idx}`} className="h-20 rounded-lg bg-slate-50/60" />
                    ))}
                    {calendar.days.map((day) => {
                      const isSelected = selectedDate === day.date;
                      const dayNum = Number(day.date.slice(8, 10));
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => setSelectedDate(day.date)}
                          className={`flex h-20 flex-col justify-between rounded-xl border p-2 text-left transition ${
                            isSelected
                              ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                              : day.isBlockedOrHoliday
                                ? 'border-rose-200 bg-rose-50/50 hover:border-rose-300'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800">{dayNum}</span>
                            {day.isBlockedOrHoliday && (
                              <span className="rounded bg-rose-100 px-1 text-[10px] font-semibold text-rose-700">
                                Off
                              </span>
                            )}
                            {!day.isBlockedOrHoliday && day.hasExtraHours && (
                              <span className="rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-700">
                                +Hrs
                              </span>
                            )}
                          </div>
                          <div className="space-y-0.5 text-[10px]">
                            {day.availableCount > 0 && (
                              <div className="font-semibold text-teal-700">
                                {day.availableCount} open
                              </div>
                            )}
                            {day.bookedCount > 0 && (
                              <div className="font-semibold text-indigo-700">
                                {day.bookedCount} booked
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Day Slot Inspector */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Clock className="h-4 w-4 text-teal-700" />
                Slots for {selectedDate || '—'}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Timezone: {calendar?.timezone ?? 'Asia/Kolkata'}
              </p>

              {isLoadingSlots ? (
                <div className="mt-4 h-48 animate-pulse rounded-xl bg-slate-100" />
              ) : daySlots.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  No slots generated for this date yet. Add a weekly rule or extra hours and click
                  Generate Slots.
                </div>
              ) : (
                <div className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
                  {daySlots.map((slot) => {
                    const isBookedOrHeld = slot.status === 'BOOKED' || slot.status === 'HELD';
                    return (
                      <div
                        key={slot.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            {formatAppointmentTimeRange(
                              slot.startTimeUtc,
                              slot.endTimeUtc,
                              calendar?.timezone ?? 'Asia/Kolkata',
                            )}
                          </div>
                          <span
                            className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              slot.status === 'AVAILABLE'
                                ? 'bg-teal-100 text-teal-800'
                                : slot.status === 'BOOKED'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : slot.status === 'HELD'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {slot.status}
                          </span>
                        </div>

                        {!isBookedOrHeld && (
                          <button
                            type="button"
                            onClick={() => void handleToggleSlot(slot)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {slot.status === 'BLOCKED' ? 'Unblock' : 'Block'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Generate Slots Bar */}
          <form
            onSubmit={handleGenerateSlots}
            className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Generate Bookable Appointment Slots
              </h2>
              <p className="text-xs text-slate-500">
                Materializes future slots from your weekly hours &amp; exceptions while respecting
                breaks, holidays, and daily caps.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">From</label>
                <input
                  type="date"
                  required
                  value={genFromDate}
                  onChange={(e) => setGenFromDate(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">To</label>
                <input
                  type="date"
                  required
                  value={genToDate}
                  onChange={(e) => setGenToDate(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={isGenerating}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isGenerating ? 'Generating...' : 'Generate Slots'}
              </button>
            </div>
          </form>

          {/* Weekly Schedule + Date Exceptions */}
          <section className="grid gap-6 lg:grid-cols-2">
            {/* Weekly Working Schedule */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">Weekly Working Days</h2>
              <form onSubmit={handleCreateWeekly} className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600">Day of Week</label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {DAY_NAMES.map((name, idx) => (
                      <option key={name} value={idx}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Start Time</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">End Time</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Break Start (Optional)
                  </label>
                  <input
                    type="time"
                    value={breakStartTime}
                    onChange={(e) => setBreakStartTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Break End (Optional)
                  </label>
                  <input
                    type="time"
                    value={breakEndTime}
                    onChange={(e) => setBreakEndTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Slot Duration (Mins)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={slotDurationMins}
                    onChange={(e) => setSlotDurationMins(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Daily Max Appointments
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={maxAppointments}
                    onChange={(e) => setMaxAppointments(e.target.value)}
                    placeholder="Unlimited"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isCreatingWeekly}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    {isCreatingWeekly ? 'Saving...' : 'Add Weekly Hours'}
                  </button>
                </div>
              </form>

              <div className="mt-5 space-y-2">
                {weeklyRules.length === 0 ? (
                  <p className="text-sm text-slate-500">No weekly working hours configured yet.</p>
                ) : (
                  weeklyRules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {DAY_NAMES[r.dayOfWeek ?? 0]} · {r.startTime}–{r.endTime}
                        </div>
                        <div className="text-xs text-slate-500">
                          {r.slotDurationMins ?? 15} min slots
                          {r.breakStartTime && r.breakEndTime
                            ? ` · Break ${r.breakStartTime}–${r.breakEndTime}`
                            : ''}
                          {r.maxAppointments ? ` · Max ${r.maxAppointments}/day` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="text-slate-500 hover:text-teal-700"
                          aria-label="Edit schedule"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRule(r.id)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label="Delete schedule"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Extra Hours, Blocked Dates & Holidays */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                Extra Hours, Holidays &amp; Leave
              </h2>
              <form onSubmit={handleCreateException} className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">Type</label>
                  <select
                    value={exceptionType}
                    onChange={(e) =>
                      setExceptionType(e.target.value as 'EXTRA_HOURS' | 'BLOCKED_DATE' | 'HOLIDAY')
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="HOLIDAY">Holiday / Leave</option>
                    <option value="BLOCKED_DATE">Block Unavailable Date</option>
                    <option value="EXTRA_HOURS">Additional Working Hours</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Date</label>
                  <input
                    type="date"
                    required
                    value={exceptionDate}
                    onChange={(e) => setExceptionDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                {exceptionType === 'EXTRA_HOURS' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">Start Time</label>
                      <input
                        type="time"
                        required
                        value={excStartTime}
                        onChange={(e) => setExcStartTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">End Time</label>
                      <input
                        type="time"
                        required
                        value={excEndTime}
                        onChange={(e) => setExcEndTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Duration (Mins)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={excDuration}
                        onChange={(e) => setExcDuration(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Max Appointments
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={excMaxAppts}
                        onChange={(e) => setExcMaxAppts(e.target.value)}
                        placeholder="Unlimited"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600">
                    Reason / Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={excReason}
                    onChange={(e) => setExcReason(e.target.value)}
                    placeholder="e.g., Medical conference, Evening clinic"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isCreatingException}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    {isCreatingException ? 'Saving...' : 'Save Exception'}
                  </button>
                </div>
              </form>

              <div className="mt-5 space-y-2">
                {exceptionRules.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No holidays, blocked dates, or extra working hours set.
                  </p>
                ) : (
                  exceptionRules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{r.specificDate}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              r.scheduleType === 'EXTRA_HOURS'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {r.scheduleType.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {r.startTime && r.endTime ? `${r.startTime}–${r.endTime} · ` : ''}
                          {r.reason ?? 'No note'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="text-slate-500 hover:text-teal-700"
                          aria-label="Edit exception"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRule(r.id)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label="Delete exception"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>

        {editingRule && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-900">Edit Schedule Rule</h2>
              <form onSubmit={handleSaveEdit} className="mt-4 space-y-3">
                {editingRule.scheduleType !== 'BLOCKED_DATE' &&
                  editingRule.scheduleType !== 'HOLIDAY' && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Start Time
                          </label>
                          <input
                            type="time"
                            required
                            value={editStart}
                            onChange={(e) => setEditStart(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            End Time
                          </label>
                          <input
                            type="time"
                            required
                            value={editEnd}
                            onChange={(e) => setEditEnd(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Break Start
                          </label>
                          <input
                            type="time"
                            value={editBreakStart}
                            onChange={(e) => setEditBreakStart(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Break End
                          </label>
                          <input
                            type="time"
                            value={editBreakEnd}
                            onChange={(e) => setEditBreakEnd(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Duration (Mins)
                          </label>
                          <input
                            type="number"
                            min={5}
                            max={180}
                            value={editDuration}
                            onChange={(e) => setEditDuration(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Daily Max
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={200}
                            value={editMaxAppts}
                            onChange={(e) => setEditMaxAppts(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                    </>
                  )}
                <div>
                  <label className="block text-xs font-medium text-slate-600">Reason / Note</label>
                  <input
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingRule(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEdit}
                    className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    {isSavingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
