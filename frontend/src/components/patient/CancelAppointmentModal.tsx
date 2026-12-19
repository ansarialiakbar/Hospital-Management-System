'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { CancellationPolicyPreview, PatientAppointmentItem } from '@hms/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { Textarea } from '@/components/ui/textarea';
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel Appointment</DialogTitle>
          <DialogDescription>
            {appointment.doctor.fullName} ·{' '}
            {formatAppointmentDate(appointment.scheduledStartUtc, appointment.doctor.timezone)} (
            {formatAppointmentTimeRange(
              appointment.scheduledStartUtc,
              appointment.scheduledEndUtc,
              appointment.doctor.timezone,
            )}
            )
          </DialogDescription>
        </DialogHeader>

        <Alert variant="warning" className="py-3 text-xs">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle className="text-xs">Cancellation &amp; Refund Policy</AlertTitle>
          <AlertDescription className="text-xs">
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
          </AlertDescription>
        </Alert>

        {error && (
          <Alert variant="destructive" className="py-2.5 text-xs">
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Reason for cancellation" htmlFor="cancel-reason" required>
            <Textarea
              id="cancel-reason"
              rows={3}
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Schedule conflict, symptoms resolved, etc."
            />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Keep Appointment
            </Button>
            <Button type="submit" variant="destructive" disabled={isSubmitting}>
              {isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
