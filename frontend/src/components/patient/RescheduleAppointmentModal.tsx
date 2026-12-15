'use client';

import React, { useEffect, useState } from 'react';
import type { AvailableRescheduleSlot, PatientAppointmentItem } from '@hms/shared';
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
  const [slots, setSlots] = useState<AvailableRescheduleSlot[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [reason, setReason] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void patientService
      .getRescheduleSlots(appointment.id)
      .then((list) => {
        setSlots(list);
        if (list[0]) {
          setSelectedSlotId(list[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load available slots');
      })
      .finally(() => setIsLoading(false));
  }, [appointment.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlotId) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await patientService.rescheduleAppointment(appointment.id, {
        newSlotId: selectedSlotId,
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
          Choose a new available slot with {appointment.doctor.fullName}.
        </p>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
            Loading available slots...
          </div>
        ) : slots.length === 0 ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            No future available slots are currently open for this doctor. Please try again later or
            cancel this appointment.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {slots.map((slot) => (
                <label
                  key={slot.id}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 text-sm ${
                    selectedSlotId === slot.id
                      ? 'border-teal-600 bg-teal-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {formatAppointmentDate(slot.startTimeUtc, appointment.doctor.timezone)}
                    </div>
                    <div className="text-xs text-slate-600">
                      {formatAppointmentTimeRange(
                        slot.startTimeUtc,
                        slot.endTimeUtc,
                        appointment.doctor.timezone,
                      )}
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="newSlotId"
                    value={slot.id}
                    checked={selectedSlotId === slot.id}
                    onChange={() => setSelectedSlotId(slot.id)}
                    className="h-4 w-4 text-teal-700"
                  />
                </label>
              ))}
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
                disabled={isSubmitting || !selectedSlotId}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isSubmitting ? 'Rescheduling...' : 'Confirm New Slot'}
              </button>
            </div>
          </form>
        )}

        {slots.length === 0 && !isLoading && (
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
