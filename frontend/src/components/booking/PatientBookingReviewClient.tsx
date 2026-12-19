'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  RefreshCw,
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
  getRefundStatusMeta,
} from '@/lib/format';
import { loadRazorpayCheckoutScript } from '@/lib/razorpay';
import { bookingService } from '@/services/booking.service';
import { paymentService } from '@/services/payment.service';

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
  const [isInitiatingPayment, setIsInitiatingPayment] = useState(false);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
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

  const handleReconcilePayment = async () => {
    if (!booking) return;
    setIsReconciling(true);
    try {
      const result = await paymentService.reconcile(booking.id);
      if (result.appointmentStatus === 'CONFIRMED') {
        toast.success('Appointment Confirmed', result.message);
      } else {
        toast.info('Payment Status Checked', result.message);
      }
      await loadBooking();
    } catch (err) {
      toast.error(
        'Status check failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to check payment status.',
      );
    } finally {
      setIsReconciling(false);
    }
  };

  const handlePayWithRazorpay = async () => {
    if (!booking) return;
    setIsInitiatingPayment(true);
    try {
      const order = await paymentService.createOrder(booking.id);
      if (order.alreadyCaptured) {
        toast.success('Appointment Confirmed', 'Your payment is already verified.');
        await loadBooking();
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || typeof window === 'undefined' || !window.Razorpay) {
        toast.error(
          'Checkout unavailable',
          'Could not load Razorpay Checkout. Check your internet connection or ad blocker.',
        );
        return;
      }

      const rzp = new window.Razorpay({
        key: order.razorpayKeyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'HMS Health',
        description: `${booking.doctor.fullName} · ${booking.bookingReference}`,
        order_id: order.razorpayOrderId,
        prefill: {
          name: order.prefill.name,
          email: order.prefill.email,
          contact: order.prefill.contact ?? undefined,
        },
        notes: {
          appointmentId: booking.id,
          bookingReference: order.bookingReference,
        },
        theme: { color: '#0f766e' },
        handler: async (response) => {
          setIsVerifyingPayment(true);
          try {
            const verification = await paymentService.verifyPayment({
              appointmentId: booking.id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            if (verification.verified) {
              toast.success(
                'Appointment Confirmed',
                `Booking ${booking.bookingReference} is confirmed.`,
              );
            } else {
              toast.info(
                'Payment Authorized',
                'Awaiting final payment capture confirmation from Razorpay.',
              );
            }
          } catch (err) {
            toast.error(
              'Payment verification error',
              err instanceof ApiClientError
                ? err.getReadableMessage()
                : 'Could not verify payment automatically. Use Check Payment Status to reconcile.',
            );
          } finally {
            setIsVerifyingPayment(false);
            await loadBooking();
          }
        },
        modal: {
          ondismiss: () => {
            toast.info(
              'Payment checkout closed',
              'If you completed payment, click Check Payment Status below to verify confirmation.',
            );
            void loadBooking();
          },
        },
      });

      rzp.on('payment.failed', (failurePayload) => {
        const code = failurePayload.error?.code ?? 'PAYMENT_FAILED';
        const description =
          failurePayload.error?.description ?? 'Payment failed during checkout.';
        toast.error('Payment failed', description);
        void paymentService
          .reportFailure({
            appointmentId: booking.id,
            razorpayOrderId: order.razorpayOrderId,
            code,
            description,
          })
          .finally(() => {
            void loadBooking();
          });
      });

      rzp.open();
    } catch (err) {
      toast.error(
        'Could not start payment',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again.',
      );
      await loadBooking();
    } finally {
      setIsInitiatingPayment(false);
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
  const isPaymentProtected =
    booking.payment?.status === 'AUTHORIZED' || booking.payment?.status === 'CAPTURED';

  return (
    <div className="space-y-6">
      {booking.status === 'CONFIRMED' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-950">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-semibold">
                Appointment Confirmed &amp; Paid
                {booking.queueNumber !== null ? ` · Token #${booking.queueNumber}` : ''}
              </p>
              <p className="text-xs text-emerald-800">
                Your payment has been verified on the server for booking {booking.bookingReference}.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/patient/queue?appointmentId=${booking.id}`}
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Live Queue Tracker
            </Link>
            <Link
              href="/patient/appointments"
              className="rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/60"
            >
              View Appointments
            </Link>
            <Link
              href="/patient/payments"
              className="rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/60"
            >
              Payment Receipt
            </Link>
          </div>
        </div>
      )}

      {isHoldActive && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold">Booking Hold Active — Complete Payment for Token</p>
              <p className="text-xs text-amber-800">
                Complete your payment before the timer expires to receive your sequential clinic
                token number.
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
          {booking.refunds && booking.refunds.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Refund Status Tracking</h2>
              <ul className="mt-4 space-y-3">
                {booking.refunds.map((refund) => {
                  const refundMeta = getRefundStatusMeta(refund.status);
                  return (
                    <li
                      key={refund.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${refundMeta.badgeClass}`}>
                          {refundMeta.label}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {formatCurrencyFromPaise(refund.amountPaise)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-slate-600">
                        <div>
                          Refund ID:{' '}
                          <span className="font-mono text-slate-800">
                            {refund.razorpayRefundId ?? refund.id.slice(0, 8)}
                          </span>
                        </div>
                        <div>Reason: {refund.reason}</div>
                        <div>
                          {refund.processedAt
                            ? `Processed on ${new Date(refund.processedAt).toLocaleString()}`
                            : `Initiated on ${new Date(refund.createdAt).toLocaleString()}`}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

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
                    Clinic Date &amp; Session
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

          {booking.refunds && booking.refunds.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Refund Status Tracking</h2>
              <ul className="mt-4 space-y-3">
                {booking.refunds.map((refund) => {
                  const refundMeta = getRefundStatusMeta(refund.status);
                  return (
                    <li
                      key={refund.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${refundMeta.badgeClass}`}>
                          {refundMeta.label}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {formatCurrencyFromPaise(refund.amountPaise)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-slate-600">
                        <div>
                          Refund ID:{' '}
                          <span className="font-mono text-slate-800">
                            {refund.razorpayRefundId ?? refund.id.slice(0, 8)}
                          </span>
                        </div>
                        <div>Reason: {refund.reason}</div>
                        <div>
                          {refund.processedAt
                            ? `Processed on ${new Date(refund.processedAt).toLocaleString()}`
                            : `Initiated on ${new Date(refund.createdAt).toLocaleString()}`}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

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
          {booking.refunds && booking.refunds.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Refund Status Tracking</h2>
              <ul className="mt-4 space-y-3">
                {booking.refunds.map((refund) => {
                  const refundMeta = getRefundStatusMeta(refund.status);
                  return (
                    <li
                      key={refund.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${refundMeta.badgeClass}`}>
                          {refundMeta.label}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {formatCurrencyFromPaise(refund.amountPaise)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-slate-600">
                        <div>
                          Refund ID:{' '}
                          <span className="font-mono text-slate-800">
                            {refund.razorpayRefundId ?? refund.id.slice(0, 8)}
                          </span>
                        </div>
                        <div>Reason: {refund.reason}</div>
                        <div>
                          {refund.processedAt
                            ? `Processed on ${new Date(refund.processedAt).toLocaleString()}`
                            : `Initiated on ${new Date(refund.createdAt).toLocaleString()}`}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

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
                    Secure Razorpay Standard Checkout
                  </div>
                  <p className="mt-1">
                    {booking.payment?.status === 'AUTHORIZED'
                      ? 'Your payment is authorized and awaiting capture confirmation. Use Check Payment Status before initiating another payment.'
                      : 'Complete payment securely via UPI, Cards, Netbanking, or Wallets. Your appointment confirms once the backend verifies the Razorpay signature and payment capture.'}
                  </p>
                </div>

                {booking.payment?.status !== 'AUTHORIZED' && (
                  <button
                    type="button"
                    onClick={() => void handlePayWithRazorpay()}
                    disabled={isInitiatingPayment || isVerifyingPayment || isReleasing}
                    className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isVerifyingPayment
                      ? 'Verifying Payment...'
                      : isInitiatingPayment
                        ? 'Opening Razorpay Checkout...'
                        : `Proceed to Payment (${formatCurrencyFromPaise(booking.consultationFeePaise)})`}
                  </button>
                )}

                {booking.payment && (
                  <button
                    type="button"
                    onClick={() => void handleReconcilePayment()}
                    disabled={isReconciling || isVerifyingPayment}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
                    {isReconciling ? 'Checking Payment Status...' : 'Check Payment Status'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleReleaseHold()}
                  disabled={isReleasing || isPaymentProtected || isVerifyingPayment}
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isReleasing ? 'Releasing Hold...' : 'Cancel Hold & Change Slot'}
                </button>
              </div>
            )}

            {isExpiredState && booking.payment && (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => void handleReconcilePayment()}
                  disabled={isReconciling}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
                  {isReconciling ? 'Reconciling Payment...' : 'Already Paid? Check Payment Status'}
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
