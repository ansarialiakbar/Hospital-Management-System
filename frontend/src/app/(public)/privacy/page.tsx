import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getSiteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Privacy Policy | HMS Health',
  description: 'How HMS Health handles account, appointment booking, and payment session data.',
};

export default function PrivacyPolicyPage() {
  const { appName } = getSiteConfig();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 outline-none sm:px-6 sm:py-16"
      >
        <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
          Legal &amp; Data Protection
        </Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          {appName} collects only the account, scheduling, and transaction details required to
          manage outpatient doctor appointments reliably.
        </p>

        <div className="mt-8 space-y-5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">1. Information Needed for Bookings</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              Patient accounts store basic profile and contact details (name, email, phone) along
              with appointment scheduling metadata (selected doctor, clinic session, token number,
              and optional visit reason). Unnecessary clinical or medical records are not collected
              during appointment booking.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">2. Authentication &amp; Role Access Control</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              Sessions use `HttpOnly` authentication cookies paired with role-based access control
              (`PATIENT`, `DOCTOR`, `ADMIN`). Patients can view only their own appointments and
              receipts; doctors can access only their own schedules and patient queue entries.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">3. Payment Processing</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              Consultation payments are processed through Razorpay Checkout and verified on the
              backend server. Card or UPI credentials are never stored on {appName} servers; only
              order, payment, receipt, and refund identifiers are retained for billing history.
            </CardContent>
          </Card>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <Link href="/refund-policy">View Cancellation &amp; Refund Policy</Link>
          </Button>
          <Button asChild>
            <Link href="/doctors">Browse Doctors</Link>
          </Button>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
