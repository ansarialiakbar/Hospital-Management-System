'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AppointmentSlotItem,
  DoctorAvailabilityRule,
  DoctorCalendarMonthResponse,
} from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentTimeRange, getSlotStatusMeta } from '@/lib/format';
import { cn } from '@/lib/utils';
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
          <section className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <CalendarIcon className="h-5 w-5 text-primary" />
                  <span>Schedule Calendar {month ? `(${month})` : ''}</span>
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => month && setMonth(shiftMonth(month, -1))}
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => month && setMonth(shiftMonth(month, 1))}
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {isLoading || !calendar ? (
                  <Skeleton className="h-72 w-full rounded-xl" />
                ) : (
                  <>
                    <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-muted-foreground">
                      {DAY_SHORT.map((d) => (
                        <div key={d} className="py-1">
                          {d}
                        </div>
                      ))}
                    </div>
                    <div className="mt-1 grid grid-cols-7 gap-1.5">
                      {Array.from({ length: firstDayOffset }).map((_, idx) => (
                        <div key={`empty-${idx}`} className="h-16 rounded-lg bg-muted/40 sm:h-20" />
                      ))}
                      {calendar.days.map((day) => {
                        const isSelected = selectedDate === day.date;
                        const dayNum = Number(day.date.slice(8, 10));
                        const dayAriaLabel = [
                          day.date,
                          day.isBlockedOrHoliday ? 'Off' : '',
                          day.availableCount > 0 ? `${day.availableCount} open` : '',
                          day.bookedCount > 0 ? `${day.bookedCount} booked` : '',
                        ]
                          .filter(Boolean)
                          .join(', ');
                        return (
                          <button
                            key={day.date}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={dayAriaLabel}
                            onClick={() => setSelectedDate(day.date)}
                            className={cn(
                              'flex h-16 flex-col justify-between rounded-xl border p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-20 sm:p-2',
                              isSelected
                                ? 'border-primary bg-accent/70 ring-1 ring-primary'
                                : day.isBlockedOrHoliday
                                  ? 'border-red-200 bg-red-50/50 hover:border-red-300'
                                  : 'border-border bg-card hover:border-slate-300',
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold tabular-nums text-navy">
                                {dayNum}
                              </span>
                              {day.isBlockedOrHoliday && (
                                <span className="rounded bg-red-100 px-1 text-[10px] font-semibold text-red-700">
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
                                <div className="font-semibold text-primary">
                                  {day.availableCount} open
                                </div>
                              )}
                              {day.bookedCount > 0 && (
                                <div className="font-semibold text-navy">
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
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-4 w-4 text-primary" />
                  <span>Slots for {selectedDate || '—'}</span>
                </CardTitle>
                <CardDescription>
                  Timezone: {calendar?.timezone ?? 'Asia/Kolkata'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {isLoadingSlots ? (
                  <Skeleton className="h-48 w-full rounded-xl" />
                ) : daySlots.length === 0 ? (
                  <EmptyState
                    title="No slots generated"
                    description="Add a weekly rule or extra hours and click Generate Slots."
                    className="px-4 py-6"
                  />
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {daySlots.map((slot) => {
                      const isBookedOrHeld = slot.status === 'BOOKED' || slot.status === 'HELD';
                      return (
                        <div
                          key={slot.id}
                          className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-navy">
                              {formatAppointmentTimeRange(
                                slot.startTimeUtc,
                                slot.endTimeUtc,
                                calendar?.timezone ?? 'Asia/Kolkata',
                              )}
                            </div>
                            <Badge
                              variant={getSlotStatusMeta(slot.status).tone}
                              className="mt-1 px-2 py-0 text-[10px]"
                            >
                              {slot.status}
                            </Badge>
                          </div>

                          {!isBookedOrHeld && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-[11px]"
                              onClick={() => void handleToggleSlot(slot)}
                            >
                              {slot.status === 'BLOCKED' ? 'Unblock' : 'Block'}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          <Card>
            <CardContent className="p-5">
              <form
                onSubmit={handleGenerateSlots}
                className="flex flex-wrap items-end justify-between gap-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-navy">
                    Generate Bookable Appointment Slots
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Materializes future slots from your weekly hours &amp; exceptions while
                    respecting breaks, holidays, and daily caps.
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <FormField label="From" htmlFor="gen-from-date">
                    <Input
                      id="gen-from-date"
                      type="date"
                      required
                      value={genFromDate}
                      onChange={(e) => setGenFromDate(e.target.value)}
                    />
                  </FormField>
                  <FormField label="To" htmlFor="gen-to-date">
                    <Input
                      id="gen-to-date"
                      type="date"
                      required
                      value={genToDate}
                      onChange={(e) => setGenToDate(e.target.value)}
                    />
                  </FormField>
                  <Button type="submit" disabled={isGenerating}>
                    {isGenerating ? 'Generating...' : 'Generate Slots'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <section className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Weekly Working Days</CardTitle>
                <CardDescription>
                  Define recurring OPD session hours, lunch breaks, and slot intervals.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateWeekly} className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Day of Week" htmlFor="weekly-day" className="sm:col-span-2">
                    <Select value={dayOfWeek} onValueChange={setDayOfWeek}>
                      <SelectTrigger id="weekly-day">
                        <SelectValue placeholder="Choose day" />
                      </SelectTrigger>
                      <SelectContent>
                        {DAY_NAMES.map((name, idx) => (
                          <SelectItem key={name} value={String(idx)}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Start Time" htmlFor="weekly-start" required>
                    <Input
                      id="weekly-start"
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </FormField>
                  <FormField label="End Time" htmlFor="weekly-end" required>
                    <Input
                      id="weekly-end"
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Break Start (Optional)" htmlFor="weekly-break-start">
                    <Input
                      id="weekly-break-start"
                      type="time"
                      value={breakStartTime}
                      onChange={(e) => setBreakStartTime(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Break End (Optional)" htmlFor="weekly-break-end">
                    <Input
                      id="weekly-break-end"
                      type="time"
                      value={breakEndTime}
                      onChange={(e) => setBreakEndTime(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Slot Duration (Mins)" htmlFor="weekly-duration">
                    <Input
                      id="weekly-duration"
                      type="number"
                      min={5}
                      max={180}
                      value={slotDurationMins}
                      onChange={(e) => setSlotDurationMins(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Daily Max Appointments" htmlFor="weekly-max">
                    <Input
                      id="weekly-max"
                      type="number"
                      min={1}
                      max={200}
                      value={maxAppointments}
                      onChange={(e) => setMaxAppointments(e.target.value)}
                      placeholder="Unlimited"
                    />
                  </FormField>
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={isCreatingWeekly}>
                      <Plus className="h-4 w-4" />
                      <span>{isCreatingWeekly ? 'Saving...' : 'Add Weekly Hours'}</span>
                    </Button>
                  </div>
                </form>

                <Separator className="my-5" />

                <div className="space-y-2">
                  {weeklyRules.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No weekly working hours configured yet.
                    </p>
                  ) : (
                    weeklyRules.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-xl border border-border px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="font-semibold text-navy">
                            {DAY_NAMES[r.dayOfWeek ?? 0]} · {r.startTime}–{r.endTime}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {r.slotDurationMins ?? 15} min slots
                            {r.breakStartTime && r.breakEndTime
                              ? ` · Break ${r.breakStartTime}–${r.breakEndTime}`
                              : ''}
                            {r.maxAppointments ? ` · Max ${r.maxAppointments}/day` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-primary"
                            onClick={() => openEditModal(r)}
                            aria-label="Edit schedule"
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDeleteRule(r.id)}
                            aria-label="Delete schedule"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Extra Hours, Holidays &amp; Leave</CardTitle>
                <CardDescription>
                  Override specific dates without disrupting already booked patients.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateException} className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Type" htmlFor="exception-type">
                    <Select
                      value={exceptionType}
                      onValueChange={(val) =>
                        setExceptionType(val as 'EXTRA_HOURS' | 'BLOCKED_DATE' | 'HOLIDAY')
                      }
                    >
                      <SelectTrigger id="exception-type">
                        <SelectValue placeholder="Choose type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="HOLIDAY">Holiday / Leave</SelectItem>
                        <SelectItem value="BLOCKED_DATE">Block Unavailable Date</SelectItem>
                        <SelectItem value="EXTRA_HOURS">Additional Working Hours</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Date" htmlFor="exception-date" required>
                    <Input
                      id="exception-date"
                      type="date"
                      required
                      value={exceptionDate}
                      onChange={(e) => setExceptionDate(e.target.value)}
                    />
                  </FormField>

                  {exceptionType === 'EXTRA_HOURS' && (
                    <>
                      <FormField label="Start Time" htmlFor="exc-start" required>
                        <Input
                          id="exc-start"
                          type="time"
                          required
                          value={excStartTime}
                          onChange={(e) => setExcStartTime(e.target.value)}
                        />
                      </FormField>
                      <FormField label="End Time" htmlFor="exc-end" required>
                        <Input
                          id="exc-end"
                          type="time"
                          required
                          value={excEndTime}
                          onChange={(e) => setExcEndTime(e.target.value)}
                        />
                      </FormField>
                      <FormField label="Duration (Mins)" htmlFor="exc-duration">
                        <Input
                          id="exc-duration"
                          type="number"
                          min={5}
                          max={180}
                          value={excDuration}
                          onChange={(e) => setExcDuration(e.target.value)}
                        />
                      </FormField>
                      <FormField label="Max Appointments" htmlFor="exc-max">
                        <Input
                          id="exc-max"
                          type="number"
                          min={1}
                          max={200}
                          value={excMaxAppts}
                          onChange={(e) => setExcMaxAppts(e.target.value)}
                          placeholder="Unlimited"
                        />
                      </FormField>
                    </>
                  )}

                  <FormField
                    label="Reason / Note (Optional)"
                    htmlFor="exc-reason"
                    className="sm:col-span-2"
                  >
                    <Input
                      id="exc-reason"
                      type="text"
                      value={excReason}
                      onChange={(e) => setExcReason(e.target.value)}
                      placeholder="e.g., Medical conference, Evening clinic"
                    />
                  </FormField>
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={isCreatingException}>
                      <Plus className="h-4 w-4" />
                      <span>{isCreatingException ? 'Saving...' : 'Save Exception'}</span>
                    </Button>
                  </div>
                </form>

                <Separator className="my-5" />

                <div className="space-y-2">
                  {exceptionRules.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No holidays, blocked dates, or extra working hours set.
                    </p>
                  ) : (
                    exceptionRules.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-xl border border-border px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-navy">{r.specificDate}</span>
                            <Badge
                              variant={
                                r.scheduleType === 'EXTRA_HOURS' ? 'info' : 'destructive'
                              }
                            >
                              {r.scheduleType.replace('_', ' ')}
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {r.startTime && r.endTime ? `${r.startTime}–${r.endTime} · ` : ''}
                            {r.reason ?? 'No note'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-primary"
                            onClick={() => openEditModal(r)}
                            aria-label="Edit exception"
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDeleteRule(r.id)}
                            aria-label="Delete exception"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </section>
        </div>

        <Dialog
          open={Boolean(editingRule)}
          onOpenChange={(open) => {
            if (!open) setEditingRule(null);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Edit Schedule Rule</DialogTitle>
            </DialogHeader>
            {editingRule && (
              <form onSubmit={handleSaveEdit} className="space-y-3">
                {editingRule.scheduleType !== 'BLOCKED_DATE' &&
                  editingRule.scheduleType !== 'HOLIDAY' && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField label="Start Time" htmlFor="edit-start" required>
                          <Input
                            id="edit-start"
                            type="time"
                            required
                            value={editStart}
                            onChange={(e) => setEditStart(e.target.value)}
                          />
                        </FormField>
                        <FormField label="End Time" htmlFor="edit-end" required>
                          <Input
                            id="edit-end"
                            type="time"
                            required
                            value={editEnd}
                            onChange={(e) => setEditEnd(e.target.value)}
                          />
                        </FormField>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField label="Break Start" htmlFor="edit-break-start">
                          <Input
                            id="edit-break-start"
                            type="time"
                            value={editBreakStart}
                            onChange={(e) => setEditBreakStart(e.target.value)}
                          />
                        </FormField>
                        <FormField label="Break End" htmlFor="edit-break-end">
                          <Input
                            id="edit-break-end"
                            type="time"
                            value={editBreakEnd}
                            onChange={(e) => setEditBreakEnd(e.target.value)}
                          />
                        </FormField>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField label="Duration (Mins)" htmlFor="edit-duration">
                          <Input
                            id="edit-duration"
                            type="number"
                            min={5}
                            max={180}
                            value={editDuration}
                            onChange={(e) => setEditDuration(e.target.value)}
                          />
                        </FormField>
                        <FormField label="Daily Max" htmlFor="edit-max">
                          <Input
                            id="edit-max"
                            type="number"
                            min={1}
                            max={200}
                            value={editMaxAppts}
                            onChange={(e) => setEditMaxAppts(e.target.value)}
                          />
                        </FormField>
                      </div>
                    </>
                  )}
                <FormField label="Reason / Note" htmlFor="edit-reason">
                  <Input
                    id="edit-reason"
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                  />
                </FormField>
                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingRule(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSavingEdit}>
                    {isSavingEdit ? 'Saving...' : 'Save Changes'}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </PortalShell>
    </AuthGuard>
  );
}
