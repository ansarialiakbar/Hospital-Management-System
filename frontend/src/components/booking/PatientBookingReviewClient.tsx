'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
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
        theme: { color: '#0D9488' },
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
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5 text-destructive" />}
        title="Booking Not Found"
        description={error ?? 'This appointment reservation could not be found.'}
        action={
          <Button asChild>
            <Link href="/doctors">
              <ArrowLeft className="h-4 w-4" />
              <span>Browse Doctors</span>
            </Link>
          </Button>
        }
      />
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
        <Alert variant="success" className="flex flex-wrap items-center justify-between gap-4">
          <CheckCircle2 className="h-5 w-5" />
          <div className="flex-1">
            <AlertTitle>
              Appointment Confirmed &amp; Paid
              {booking.queueNumber !== null ? ` · Token #${booking.queueNumber}` : ''}
            </AlertTitle>
            <AlertDescription className="text-xs">
              Your payment has been verified on the server for booking {booking.bookingReference}.
            </AlertDescription>
          </div>
          <div className="flex flex-wrap gap-2 pl-0 sm:pl-4">
            <Button asChild size="sm" className="bg-success text-success-foreground hover:bg-success/90">
              <Link href={`/patient/queue?appointmentId=${booking.id}`}>
                <Activity className="h-3.5 w-3.5" />
                <span>Live Queue Tracker</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/patient/appointments">View Appointments</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/patient/payments">Payment Receipt</Link>
            </Button>
          </div>
        </Alert>
      )}

      {isHoldActive && (
        <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-4">
          <Clock className="h-5 w-5" />
          <div className="flex-1">
            <AlertTitle>Booking Hold Active — Complete Payment for Token</AlertTitle>
            <AlertDescription className="text-xs">
              Complete your payment before the timer expires to receive your sequential clinic
              token number.
            </AlertDescription>
          </div>
          {secondsLeft !== null && (
            <div className="rounded-xl border border-amber-300 bg-card px-4 py-2 text-center shadow-sm">
              <div className="text-[11px] font-medium uppercase tracking-wide text-amber-800">
                Hold Expires In
              </div>
              <div
                data-testid="reservation-countdown"
                className="font-mono text-lg font-bold tabular-nums text-navy"
              >
                {formatCountdown(secondsLeft)}
              </div>
            </div>
          )}
        </Alert>
      )}

      {isExpiredState && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-4">
          <AlertTriangle className="h-5 w-5" />
          <div className="flex-1">
            <AlertTitle>Reservation Hold Expired</AlertTitle>
            <AlertDescription className="text-xs">
              This temporary slot hold is no longer active. Please select an open slot again.
            </AlertDescription>
          </div>
          <Button asChild variant="destructive" size="sm">
            <Link href={`/doctors/${booking.doctor.slug}`}>Choose Another Slot</Link>
          </Button>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Booking Reference
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold text-navy">
                    {booking.bookingReference}
                  </div>
                </div>
                <StatusBadge meta={statusMeta} />
              </div>

              <Separator className="my-4" />

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="flex items-start gap-3">
                  <Stethoscope className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Doctor</div>
                    <div className="text-sm font-semibold text-navy">{booking.doctor.fullName}</div>
                    {booking.doctor.primarySpecialization && (
                      <div className="text-xs font-medium text-primary">
                        {booking.doctor.primarySpecialization}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">
                      Clinic / Hospital
                    </div>
                    <div className="text-sm font-semibold text-navy">
                      {booking.doctor.clinicName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {booking.doctor.clinicAddress}, {booking.doctor.city}, {booking.doctor.state}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Calendar className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">
                      Clinic Date &amp; Session
                    </div>
                    <div className="text-sm font-semibold text-navy">
                      {formatAppointmentDate(booking.scheduledStartUtc, booking.doctor.timezone)}
                    </div>
                    <div className="text-xs text-muted-foreground">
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
                  <FileText className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">
                      Consultation Type
                    </div>
                    <div className="text-sm font-semibold text-navy">
                      {booking.service?.name ?? 'Standard Consultation'}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Estimated duration: {booking.estimatedDurationMins} mins
                    </div>
                  </div>
                </div>
              </div>

              {booking.reasonForVisit && (
                <div className="mt-5 rounded-xl border border-border bg-muted/40 p-4">
                  <div className="text-xs font-medium text-muted-foreground">Reason for Visit</div>
                  <p className="mt-1 text-sm text-foreground">{booking.reasonForVisit}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {booking.refunds && booking.refunds.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Refund Status Tracking</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {booking.refunds.map((refund) => {
                    const refundMeta = getRefundStatusMeta(refund.status);
                    return (
                      <li
                        key={refund.id}
                        className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge meta={refundMeta} />
                          <span className="text-sm font-bold tabular-nums text-navy">
                            {formatCurrencyFromPaise(refund.amountPaise)}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1 text-muted-foreground">
                          <div>
                            Refund ID:{' '}
                            <span className="font-mono text-foreground">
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
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Booking Activity History</CardTitle>
            </CardHeader>
            <CardContent>
              {booking.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No status transitions recorded yet.
                </p>
              ) : (
                <ol className="space-y-3">
                  {booking.history.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-4 border-l-2 border-primary/40 pl-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-navy">
                          {item.fromStatus
                            ? `${item.fromStatus} -> ${item.toStatus}`
                            : item.toStatus}
                        </div>
                        {item.reason && (
                          <div className="text-xs text-muted-foreground">{item.reason}</div>
                        )}
                      </div>
                      <time className="shrink-0 text-[11px] text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Fee Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 border-b border-border pb-4 text-sm">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Consultation Fee</span>
                  <span className="font-medium tabular-nums text-foreground">
                    {formatCurrencyFromPaise(booking.consultationFeePaise)}
                  </span>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between text-base font-bold text-navy">
                <span>Total Payable</span>
                <span className="tabular-nums">
                  {formatCurrencyFromPaise(booking.consultationFeePaise)}
                </span>
              </div>

              {booking.status === 'PENDING_PAYMENT' && !isExpiredState && (
                <div className="mt-5 space-y-3">
                  <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5 font-semibold text-navy">
                      <CreditCard className="h-4 w-4 text-primary" />
                      <span>Secure Razorpay Standard Checkout</span>
                    </div>
                    <p className="mt-1">
                      {booking.payment?.status === 'AUTHORIZED'
                        ? 'Your payment is authorized and awaiting capture confirmation. Use Check Payment Status before initiating another payment.'
                        : 'Complete payment securely via UPI, Cards, Netbanking, or Wallets. Your appointment confirms once the backend verifies the Razorpay signature and payment capture.'}
                    </p>
                  </div>

                  {booking.payment?.status !== 'AUTHORIZED' && (
                    <Button
                      type="button"
                      className="w-full"
                      size="lg"
                      onClick={() => void handlePayWithRazorpay()}
                      disabled={isInitiatingPayment || isVerifyingPayment || isReleasing}
                    >
                      {isVerifyingPayment
                        ? 'Verifying Payment...'
                        : isInitiatingPayment
                          ? 'Opening Razorpay Checkout...'
                          : `Proceed to Payment (${formatCurrencyFromPaise(booking.consultationFeePaise)})`}
                    </Button>
                  )}

                  {booking.payment && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full border border-teal-200 bg-accent text-navy hover:bg-accent/80"
                      onClick={() => void handleReconcilePayment()}
                      disabled={isReconciling || isVerifyingPayment}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
                      <span>
                        {isReconciling ? 'Checking Payment Status...' : 'Check Payment Status'}
                      </span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => void handleReleaseHold()}
                    disabled={isReleasing || isPaymentProtected || isVerifyingPayment}
                  >
                    {isReleasing ? 'Releasing Hold...' : 'Cancel Hold & Change Slot'}
                  </Button>
                </div>
              )}

              {isExpiredState && booking.payment && (
                <div className="mt-5">
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full border border-teal-200 bg-accent text-navy hover:bg-accent/80"
                    onClick={() => void handleReconcilePayment()}
                    disabled={isReconciling}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
                    <span>
                      {isReconciling
                        ? 'Reconciling Payment...'
                        : 'Already Paid? Check Payment Status'}
                    </span>
                  </Button>
                </div>
              )}

              <div className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Final fee and slot availability are strictly verified on the backend server.
                </span>
              </div>
            </CardContent>
          </Card>

          <Link
            href={`/doctors/${booking.doctor.slug}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Doctor Profile</span>
          </Link>
        </aside>
      </div>
    </div>
  );
}
