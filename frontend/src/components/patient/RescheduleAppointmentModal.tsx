'use client';

import React, { useEffect, useState } from 'react';
import { Calendar, Info } from 'lucide-react';
import type { AvailableRescheduleSession, PatientAppointmentItem } from '@hms/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate, formatAppointmentTimeRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import { patientService } from '@/services/patient.service';

interface RescheduleAppointmentModalProps {
  appointment: PatientAppointmentItem;
  onClose: () => void;
  onRescheduled: () => void;
}

export function RescheduleAppointmentModal({
  appointment,
  onClose,
  onRescheduled,
}: RescheduleAppointmentModalProps) {
  const [sessions, setSessions] = useState<AvailableRescheduleSession[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [reason, setReason] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void patientService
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
      await patientService.rescheduleAppointment(appointment.id, {
        newAvailabilityId: chosen.availabilityId,
        newDate: chosen.date,
        reason: reason || undefined,
      });
      onRescheduled();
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
          <DialogTitle>Reschedule Appointment</DialogTitle>
          <DialogDescription>
            Choose a new clinic date and session with {appointment.doctor.fullName}. Your updated
            token number will be assigned automatically.
          </DialogDescription>
        </DialogHeader>

        <Alert variant="info" className="py-2.5 text-xs">
          <Info className="h-4 w-4" />
          <AlertDescription className="text-xs">
            Policy: Rescheduling is allowed up to 4 hours before the scheduled start time without
            requiring a second payment.
          </AlertDescription>
        </Alert>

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
              No upcoming clinic sessions are currently open for this doctor. Please try again later
              or cancel this appointment.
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
                          {formatAppointmentDate(s.startTimeUtc, appointment.doctor.timezone)} ·{' '}
                          {s.label}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {formatAppointmentTimeRange(
                          s.startTimeUtc,
                          s.endTimeUtc,
                          appointment.doctor.timezone,
                        )}
                      </div>
                    </div>
                    <input
                      type="radio"
                      name="newSessionKey"
                      value={key}
                      checked={checked}
                      onChange={() => setSelectedKey(key)}
                      className="h-4 w-4 accent-teal-600"
                    />
                  </label>
                );
              })}
            </div>

            <FormField label="Note (Optional)" htmlFor="reschedule-note">
              <Input
                id="reschedule-note"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for rescheduling"
              />
            </FormField>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button type="submit" disabled={isSubmitting || !selectedKey}>
                {isSubmitting ? 'Rescheduling...' : 'Confirm New Session'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
