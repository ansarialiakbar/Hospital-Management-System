'use client';

import React, { useEffect, useState } from 'react';
import type { CancellationPolicyPreview, PatientAppointmentItem } from '@hms/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
} from '@/lib/format';
import { patientService } from '@/services/patient.service';

interface CancelAppointmentModalProps {
  appointment: PatientAppointmentItem;
  onClose: () => void;
  onCancelled: (message: string) => void;
}

export function CancelAppointmentModal({
  appointment,
  onClose,
  onCancelled,
}: CancelAppointmentModalProps) {
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<CancellationPolicyPreview | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(
    typeof patientService.getCancellationPreview === 'function',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof patientService.getCancellationPreview !== 'function') {
      setIsLoadingPreview(false);
      return;
    }
    let cancelled = false;
    void patientService
      .getCancellationPreview(appointment.id)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {
        // Fallback to static policy summary if preview lookup fails
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appointment.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await patientService.cancelAppointment(appointment.id, { reason });
      const msg =
        res.refundAmountPaise > 0
          ? `Appointment cancelled. Refund of ${formatCurrencyFromPaise(res.refundAmountPaise)} (${res.refundStatus === 'PROCESSED' ? 'processed' : 'initiated'}${res.razorpayRefundId ? ` · ${res.razorpayRefundId}` : ''}).`
          : 'Appointment cancelled successfully.';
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
        <h2 className="text-lg font-bold text-slate-900">Cancel Appointment</h2>
        <p className="mt-1 text-sm text-slate-600">
          {appointment.doctor.fullName} ·{' '}
          {formatAppointmentDate(appointment.scheduledStartUtc, appointment.doctor.timezone)} (
          {formatAppointmentTimeRange(
            appointment.scheduledStartUtc,
            appointment.scheduledEndUtc,
            appointment.doctor.timezone,
          )}
          )
        </p>

        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          {isLoadingPreview ? (
            <span>Calculating your refund eligibility...</span>
          ) : preview ? (
            <div className="space-y-1">
              <div className="font-semibold">
                {preview.paidAmountPaise > 0
                  ? `Eligible Refund: ${formatCurrencyFromPaise(preview.refundAmountPaise)} (${preview.refundPercentage}%)`
                  : 'No payment refund applies'}
              </div>
              <p>{preview.policySummary}</p>
            </div>
          ) : (
            <span>
              Refund Policy: 100% refund ≥ 24 hours before visit, 50% refund between 4–24 hours,
              and no refund within 4 hours of the appointment.
            </span>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="cancel-reason" className="block text-sm font-medium text-slate-700">
              Reason for cancellation
            </label>
            <textarea
              id="cancel-reason"
              rows={3}
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Schedule conflict, symptoms resolved, etc."
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Keep Appointment
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
