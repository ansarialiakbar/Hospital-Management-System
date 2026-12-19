'use client';

import React, { useEffect, useState } from 'react';
import type { AvailableRescheduleSession, PatientAppointmentItem } from '@hms/shared';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate, formatAppointmentTimeRange } from '@/lib/format';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-bold text-slate-900">Reschedule Appointment</h2>
        <p className="mt-1 text-sm text-slate-600">
          Choose a new clinic date and session with {appointment.doctor.fullName}. Your updated
          token number will be assigned automatically.
        </p>
        <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Policy: Rescheduling is allowed up to 4 hours before the scheduled start time without
          requiring a second payment.
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
            Loading available clinic sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            No upcoming clinic sessions are currently open for this doctor. Please try again later
            or cancel this appointment.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {sessions.map((s) => {
                const key = `${s.availabilityId}::${s.date}`;
                return (
                  <label
                    key={key}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-sm ${
                      selectedKey === key
                        ? 'border-teal-600 bg-teal-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="font-medium text-slate-900">
                        {formatAppointmentDate(s.startTimeUtc, appointment.doctor.timezone)} ·{' '}
                        {s.label}
                      </div>
                      <div className="text-xs text-slate-600">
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
                      checked={selectedKey === key}
                      onChange={() => setSelectedKey(key)}
                      className="h-4 w-4 text-teal-700"
                    />
                  </label>
                );
              })}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Note (Optional)</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for rescheduling"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedKey}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isSubmitting ? 'Rescheduling...' : 'Confirm New Session'}
              </button>
            </div>
          </form>
        )}

        {sessions.length === 0 && !isLoading && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
