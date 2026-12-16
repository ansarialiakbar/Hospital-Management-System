'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import type { BookingDetailResponse } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
} from '@/lib/format';
import { bookingService } from '@/services/booking.service';

function formatCountdown(secondsLeft: number): string {
  const safeSeconds = Math.max(0, Math.floor(secondsLeft));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PatientBookingReviewClient({ appointmentId }: { appointmentId: string }) {
  const router = useRouter();
  const toast = useToast();

  const [booking, setBooking] = useState<BookingDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isReleasing, setIsReleasing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const loadBooking = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const detail = await bookingService.getDetail(appointmentId);
      setBooking(detail);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to load booking details',
      );
    } finally {
      setIsLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    if (!appointmentId) return;
    void loadBooking();
  }, [appointmentId, loadBooking]);

  useEffect(() => {
    if (!booking || booking.status !== 'PENDING_PAYMENT' || !booking.reservationExpiresAt) {
      setSecondsLeft(null);
      return;
    }

    const expiresAtMs = new Date(booking.reservationExpiresAt).getTime();
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [booking]);

  const handleReleaseHold = async () => {
    if (!booking) return;
    setIsReleasing(true);
    try {
      await bookingService.release(booking.id);
      toast.info('Slot hold released', 'You can pick a different date or time slot.');
      router.push(`/doctors/${booking.doctor.slug}`);
    } catch (err) {
      toast.error(
        'Could not release hold',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again.',
      );
      await loadBooking();
    } finally {
      setIsReleasing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-600" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900">Booking Not Found</h2>
        <p className="mt-1 text-sm text-slate-600">
          {error ?? 'This appointment reservation could not be found.'}
        </p>
        <Link
          href="/doctors"
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Browse Doctors
        </Link>
      </div>
    );
  }

  const statusMeta = getAppointmentStatusMeta(booking.status);
  const isHoldActive =
    booking.status === 'PENDING_PAYMENT' && (secondsLeft === null || secondsLeft > 0);
  const isExpiredState =
    booking.status === 'EXPIRED' || (booking.status === 'PENDING_PAYMENT' && secondsLeft === 0);

  return (
    <div className="space-y-6">
      {isHoldActive && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold">Temporary Slot Reservation Active</p>
              <p className="text-xs text-amber-800">
                Your slot is temporarily held while you review and proceed to payment. Expired holds
                are automatically released.
              </p>
            </div>
          </div>
          {secondsLeft !== null && (
            <div className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wide text-amber-700">
                Hold Expires In
              </div>
              <div
                data-testid="reservation-countdown"
                className="font-mono text-lg font-bold text-amber-950"
              >
                {formatCountdown(secondsLeft)}
              </div>
            </div>
          )}
        </div>
      )}

      {isExpiredState && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-900">
          <div>
            <p className="text-sm font-semibold">Reservation Hold Expired</p>
            <p className="text-xs text-rose-800">
              This temporary slot hold is no longer active. Please select an open slot again.
            </p>
          </div>
          <Link
            href={`/doctors/${booking.doctor.slug}`}
            className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Choose Another Slot
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Booking Reference
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold text-slate-900">
                  {booking.bookingReference}
                </div>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <Stethoscope className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <div>
                  <div className="text-xs font-medium text-slate-500">Doctor</div>
                  <div className="text-sm font-semibold text-slate-900">
                    {booking.doctor.fullName}
                  </div>
                  {booking.doctor.primarySpecialization && (
                    <div className="text-xs text-teal-700">
                      {booking.doctor.primarySpecialization}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <div>
                  <div className="text-xs font-medium text-slate-500">Clinic / Hospital</div>
                  <div className="text-sm font-semibold text-slate-900">
                    {booking.doctor.clinicName}
                  </div>
                  <div className="text-xs text-slate-600">
                    {booking.doctor.clinicAddress}, {booking.doctor.city}, {booking.doctor.state}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Calendar className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Appointment Date &amp; Time
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {formatAppointmentDate(booking.scheduledStartUtc, booking.doctor.timezone)}
                  </div>
                  <div className="text-xs text-slate-700">
                    {formatAppointmentTimeRange(
                      booking.scheduledStartUtc,
                      booking.scheduledEndUtc,
                      booking.doctor.timezone,
                    )}{' '}
                    ({booking.doctor.timezone})
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <div>
                  <div className="text-xs font-medium text-slate-500">Consultation Type</div>
                  <div className="text-sm font-semibold text-slate-900">
                    {booking.service?.name ?? 'Standard Consultation'}
                  </div>
                  <div className="text-xs text-slate-600">
                    Estimated duration: {booking.estimatedDurationMins} mins
                  </div>
                </div>
              </div>
            </div>

            {booking.reasonForVisit && (
              <div className="mt-5 rounded-xl bg-slate-50 p-4">
                <div className="text-xs font-medium text-slate-500">Reason for Visit</div>
                <p className="mt-1 text-sm text-slate-800">{booking.reasonForVisit}</p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Booking Activity History</h2>
            {booking.history.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No status transitions recorded yet.</p>
            ) : (
              <ol className="mt-4 space-y-3">
                {booking.history.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-4 border-l-2 border-teal-200 pl-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {item.fromStatus ? `${item.fromStatus} -> ${item.toStatus}` : item.toStatus}
                      </div>
                      {item.reason && <div className="text-xs text-slate-600">{item.reason}</div>}
                    </div>
                    <time className="shrink-0 text-[11px] text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Fee Summary</h2>
            <div className="mt-4 space-y-2 border-b border-slate-100 pb-4 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>Consultation Fee</span>
                <span className="font-medium text-slate-900">
                  {formatCurrencyFromPaise(booking.consultationFeePaise)}
                </span>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between text-base font-bold text-slate-900">
              <span>Total Payable</span>
              <span>{formatCurrencyFromPaise(booking.consultationFeePaise)}</span>
            </div>

            {booking.status === 'PENDING_PAYMENT' && !isExpiredState && (
              <div className="mt-5 space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <CreditCard className="h-4 w-4 text-teal-700" />
                    Razorpay Checkout (Phase 8)
                  </div>
                  <p className="mt-1">
                    Server-side reservation and concurrency locking are active. Online Razorpay
                    Order creation and signature verification connect in Phase 8.
                  </p>
                </div>

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="w-full cursor-not-allowed rounded-lg bg-teal-700/60 px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Proceed to Payment (Activates in Phase 8)
                </button>

                <button
                  type="button"
                  onClick={() => void handleReleaseHold()}
                  disabled={isReleasing}
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {isReleasing ? 'Releasing Hold...' : 'Cancel Hold & Change Slot'}
                </button>
              </div>
            )}

            <div className="mt-4 flex items-start gap-2 text-xs text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <span>
                Final fee and slot availability are strictly verified on the backend server.
              </span>
            </div>
          </section>

          <Link
            href={`/doctors/${booking.doctor.slug}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Doctor Profile
          </Link>
        </aside>
      </div>
    </div>
  );
}
