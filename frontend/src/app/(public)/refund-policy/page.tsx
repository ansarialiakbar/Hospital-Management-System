import type { Metadata } from 'next';
import Link from 'next/link';
import { BOOKING_HOLD_TTL_MINUTES, CANCELLATION_POLICY } from '@hms/shared';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata: Metadata = {
  title: 'Cancellation & Refund Policy | HMS Health',
  description:
    'Transparent appointment hold, rescheduling, and Razorpay refund tiers on HMS Health.',
};

export default function RefundPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 outline-none sm:px-6 sm:py-16"
      >
        <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
          Booking &amp; Refund Terms
        </Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy sm:text-4xl">
          Cancellation &amp; Refund Policy
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          All cancellation and rescheduling rules are enforced consistently on the server when you
          update a confirmed appointment.
        </p>

        <div className="mt-8 space-y-5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Patient Cancellation Refund Tiers</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm text-muted-foreground">
              <p>
                <strong className="text-navy">
                  {CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE}+ hours before session start:
                </strong>{' '}
                100% refund to original payment method and slot release.
              </p>
              <p>
                <strong className="text-navy">
                  {CANCELLATION_POLICY.PARTIAL_REFUND_HOURS_BEFORE} to{' '}
                  {CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE} hours before session start:
                </strong>{' '}
                {CANCELLATION_POLICY.PARTIAL_REFUND_PERCENTAGE}% partial refund and slot release.
              </p>
              <p>
                <strong className="text-navy">
                  Within {CANCELLATION_POLICY.PARTIAL_REFUND_HOURS_BEFORE} hours of session start:
                </strong>{' '}
                No refund applies and the paid booking slot is retained.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Doctor / Clinic Cancellations</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              If a doctor or clinic administrator cancels a paid appointment, a 100% refund is
              initiated automatically regardless of how close the cancellation occurs before the
              session.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Rescheduling &amp; Unpaid Checkout Holds</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>
                Patients may reschedule confirmed appointments at least{' '}
                <strong className="text-navy">
                  {CANCELLATION_POLICY.RESCHEDULE_CUTOFF_HOURS_BEFORE} hours
                </strong>{' '}
                before the scheduled session start.
              </p>
              <p>
                Unpaid appointment holds automatically expire after{' '}
                <strong className="text-navy">{BOOKING_HOLD_TTL_MINUTES} minutes</strong> if payment
                is not completed.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <Link href="/patient/appointments">Manage My Appointments</Link>
          </Button>
          <Button asChild>
            <Link href="/doctors">Find a Doctor</Link>
          </Button>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
