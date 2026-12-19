'use client';

import React, { useEffect, useState } from 'react';
import type {
  AppointmentAuditDetail,
  AvailableRescheduleSession,
  DoctorAppointmentItem,
} from '@hms/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getRefundStatusMeta,
} from '@/lib/format';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-bold text-slate-900">Cancel Patient Appointment</h2>
        <p className="mt-1 text-sm text-slate-600">
          {appointment.patient.fullName} ({appointment.bookingReference}) ·{' '}
          {formatAppointmentDate(appointment.scheduledStartUtc, timezone)} (
          {formatAppointmentTimeRange(
            appointment.scheduledStartUtc,
            appointment.scheduledEndUtc,
            timezone,
          )}
          )
        </p>

        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          Doctor cancellation automatically initiates a 100% refund for any captured consultation
          payment and notifies the patient immediately.
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="doctor-cancel-reason"
              className="block text-sm font-medium text-slate-700"
            >
              Cancellation Reason
            </label>
            <textarea
              id="doctor-cancel-reason"
              rows={3}
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Emergency procedure, clinic holiday, physician unavailable, etc."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {isSubmitting ? 'Cancelling...' : 'Confirm Doctor Cancellation'}
            </button>
          </div>
        </form>
      </div>
    </div>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-bold text-slate-900">Reschedule Patient Appointment</h2>
        <p className="mt-1 text-sm text-slate-600">
          Move {appointment.patient.fullName} ({appointment.bookingReference}) to another clinic
          session. Patient payment stays valid and a new queue token is assigned if the date changes.
        </p>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
            Loading your open clinic sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            No upcoming clinic sessions are currently open. Add clinic hours under Availability first.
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
                        {formatAppointmentDate(s.startTimeUtc, timezone)} · {s.label}
                      </div>
                      <div className="text-xs text-slate-600">
                        {formatAppointmentTimeRange(s.startTimeUtc, s.endTimeUtc, timezone)}
                      </div>
                    </div>
                    <input
                      type="radio"
                      name="doctorNewSessionKey"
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
              <label className="block text-sm font-medium text-slate-700">
                Note for Patient (Optional)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="OPD timing adjustment, doctor schedule update..."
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
                {isSubmitting ? 'Rescheduling...' : 'Confirm Reschedule'}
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Appointment Audit Trail</h2>
            {audit && <p className="font-mono text-xs text-slate-500">{audit.bookingReference}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="mt-4 text-sm text-slate-600">Loading status history...</div>
        ) : audit ? (
          <div className="mt-4 max-h-96 space-y-5 overflow-y-auto pr-1">
            {audit.refunds.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Refunds
                </h3>
                <ul className="mt-2 space-y-2">
                  {audit.refunds.map((refund) => {
                    const meta = getRefundStatusMeta(refund.status);
                    return (
                      <li
                        key={refund.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className={`rounded-full px-2 py-0.5 font-semibold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <span className="font-bold text-slate-900">
                            {formatCurrencyFromPaise(refund.amountPaise)}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-600">
                          Ref: <span className="font-mono">{refund.razorpayRefundId ?? refund.id.slice(0, 8)}</span>
                        </div>
                        <div className="text-slate-600">{refund.reason}</div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Status Transitions
              </h3>
              {audit.history.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No history entries recorded.</p>
              ) : (
                <ol className="mt-2 space-y-3">
                  {audit.history.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-4 border-l-2 border-teal-200 pl-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {entry.fromStatus ? `${entry.fromStatus} -> ${entry.toStatus}` : entry.toStatus}
                        </div>
                        {entry.changedByName && (
                          <div className="text-slate-500">
                            By: {entry.changedByName} ({entry.changedByRole})
                          </div>
                        )}
                        {entry.reason && <div className="text-slate-700">{entry.reason}</div>}
                      </div>
                      <time className="shrink-0 text-[11px] text-slate-500">
                        {new Date(entry.createdAt).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
