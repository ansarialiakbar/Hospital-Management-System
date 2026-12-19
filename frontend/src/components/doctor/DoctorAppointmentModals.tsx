'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar } from 'lucide-react';
import type {
  AppointmentAuditDetail,
  AvailableRescheduleSession,
  DoctorAppointmentItem,
} from '@hms/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getRefundStatusMeta,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { doctorService } from '@/services/doctor.service';

interface DoctorCancelModalProps {
  appointment: DoctorAppointmentItem;
  timezone: string;
  onClose: () => void;
  onCancelled: (message: string) => void;
}

export function DoctorCancelAppointmentModal({
  appointment,
  timezone,
  onClose,
  onCancelled,
}: DoctorCancelModalProps) {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const outcome = await doctorService.cancelAppointment(appointment.id, { reason });
      const msg =
        outcome.refundAmountPaise > 0
          ? `Appointment ${appointment.bookingReference} cancelled. Full refund of ${formatCurrencyFromPaise(outcome.refundAmountPaise)} (${outcome.refundStatus === 'PROCESSED' ? 'processed' : 'initiated'}${outcome.razorpayRefundId ? ` · ${outcome.razorpayRefundId}` : ''}) triggered for the patient.`
          : `Appointment ${appointment.bookingReference} cancelled and patient notified.`;
      onCancelled(msg);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to cancel appointment');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel Patient Appointment</DialogTitle>
          <DialogDescription>
            {appointment.patient.fullName} ({appointment.bookingReference}) ·{' '}
            {formatAppointmentDate(appointment.scheduledStartUtc, timezone)} (
            {formatAppointmentTimeRange(
              appointment.scheduledStartUtc,
              appointment.scheduledEndUtc,
              timezone,
            )}
            )
          </DialogDescription>
        </DialogHeader>

        <Alert variant="warning" className="py-2.5 text-xs">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="text-xs">
            Doctor cancellation automatically initiates a 100% refund for any captured consultation
            payment and notifies the patient immediately.
          </AlertDescription>
        </Alert>

        {error && (
          <Alert variant="destructive" className="py-2.5 text-xs">
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Cancellation Reason" htmlFor="doctor-cancel-reason" required>
            <Textarea
              id="doctor-cancel-reason"
              rows={3}
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Emergency procedure, clinic holiday, physician unavailable, etc."
            />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Back
            </Button>
            <Button type="submit" variant="destructive" disabled={isSubmitting}>
              {isSubmitting ? 'Cancelling...' : 'Confirm Doctor Cancellation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DoctorRescheduleModalProps {
  appointment: DoctorAppointmentItem;
  timezone: string;
  onClose: () => void;
  onRescheduled: (message: string) => void;
}

export function DoctorRescheduleAppointmentModal({
  appointment,
  timezone,
  onClose,
  onRescheduled,
}: DoctorRescheduleModalProps) {
  const [sessions, setSessions] = useState<AvailableRescheduleSession[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [reason, setReason] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void doctorService
      .getRescheduleSessions(appointment.id)
      .then((list) => {
        setSessions(list);
        if (list[0]) {
          setSelectedKey(`${list[0].availabilityId}::${list[0].date}`);
        }
      })
      .catch((err) => {
        setError(
          err instanceof ApiClientError ? err.message : 'Unable to load available sessions',
        );
      })
      .finally(() => setIsLoading(false));
  }, [appointment.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = sessions.find((s) => `${s.availabilityId}::${s.date}` === selectedKey);
    if (!chosen) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const updated = await doctorService.rescheduleAppointment(appointment.id, {
        newAvailabilityId: chosen.availabilityId,
        newDate: chosen.date,
        reason: reason || undefined,
      });
      onRescheduled(
        `Appointment ${appointment.bookingReference} rescheduled to ${formatAppointmentDate(
          updated.scheduledStartUtc,
          timezone,
        )}${updated.queueNumber ? ` (Token #${updated.queueNumber})` : ''}. Patient has been notified.`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reschedule appointment');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Reschedule Patient Appointment</DialogTitle>
          <DialogDescription>
            Move {appointment.patient.fullName} ({appointment.bookingReference}) to another clinic
            session. Patient payment stays valid and a new queue token is assigned if the date
            changes.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive" className="py-2.5 text-xs">
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="space-y-2 py-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : sessions.length === 0 ? (
          <>
            <div className="rounded-xl border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
              No upcoming clinic sessions are currently open. Add clinic hours under Availability
              first.
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {sessions.map((s) => {
                const key = `${s.availabilityId}::${s.date}`;
                const checked = selectedKey === key;
                return (
                  <label
                    key={key}
                    className={cn(
                      'flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-sm transition-colors',
                      checked
                        ? 'border-primary bg-accent/60'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div>
                      <div className="flex items-center gap-1.5 font-medium text-navy">
                        <Calendar className="h-3.5 w-3.5 text-primary" />
                        <span>
                          {formatAppointmentDate(s.startTimeUtc, timezone)} · {s.label}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {formatAppointmentTimeRange(s.startTimeUtc, s.endTimeUtc, timezone)}
                      </div>
                    </div>
                    <input
                      type="radio"
                      name="doctorNewSessionKey"
                      value={key}
                      checked={checked}
                      onChange={() => setSelectedKey(key)}
                      className="h-4 w-4 accent-teal-600"
                    />
                  </label>
                );
              })}
            </div>

            <FormField label="Note for Patient (Optional)" htmlFor="doctor-reschedule-note">
              <Input
                id="doctor-reschedule-note"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="OPD timing adjustment, doctor schedule update..."
              />
            </FormField>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button type="submit" disabled={isSubmitting || !selectedKey}>
                {isSubmitting ? 'Rescheduling...' : 'Confirm Reschedule'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface DoctorAuditHistoryModalProps {
  appointmentId: string;
  onClose: () => void;
}

export function DoctorAuditHistoryModal({ appointmentId, onClose }: DoctorAuditHistoryModalProps) {
  const [audit, setAudit] = useState<AppointmentAuditDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void doctorService
      .getAppointmentHistory(appointmentId)
      .then((res) => setAudit(res))
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load audit trail');
      })
      .finally(() => setIsLoading(false));
  }, [appointmentId]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Appointment Audit Trail</DialogTitle>
          <DialogDescription className="font-mono text-xs">
            {audit?.bookingReference ?? 'Loading booking status log...'}
          </DialogDescription>
        </DialogHeader>

        <Separator />

        {error && (
          <Alert variant="destructive" className="py-2.5 text-xs">
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="space-y-2 py-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : audit ? (
          <div className="max-h-96 space-y-5 overflow-y-auto pr-1">
            {audit.refunds.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Refunds
                </h3>
                <ul className="mt-2 space-y-2">
                  {audit.refunds.map((refund) => {
                    const meta = getRefundStatusMeta(refund.status);
                    return (
                      <li
                        key={refund.id}
                        className="rounded-xl border border-border bg-muted/40 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <StatusBadge meta={meta} />
                          <span className="font-bold tabular-nums text-navy">
                            {formatCurrencyFromPaise(refund.amountPaise)}
                          </span>
                        </div>
                        <div className="mt-1.5 text-muted-foreground">
                          Ref:{' '}
                          <span className="font-mono text-foreground">
                            {refund.razorpayRefundId ?? refund.id.slice(0, 8)}
                          </span>
                        </div>
                        <div className="text-muted-foreground">{refund.reason}</div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Status Transitions
              </h3>
              {audit.history.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  No history entries recorded.
                </p>
              ) : (
                <ol className="mt-2 space-y-3">
                  {audit.history.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-4 border-l-2 border-primary/40 pl-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-navy">
                          {entry.fromStatus
                            ? `${entry.fromStatus} -> ${entry.toStatus}`
                            : entry.toStatus}
                        </div>
                        {entry.changedByName && (
                          <div className="text-muted-foreground">
                            By: {entry.changedByName} ({entry.changedByRole})
                          </div>
                        )}
                        {entry.reason && <div className="text-foreground">{entry.reason}</div>}
                      </div>
                      <time className="shrink-0 text-[11px] text-muted-foreground">
                        {new Date(entry.createdAt).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
