import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getSiteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Terms & Conditions | HMS Health',
  description: 'Platform usage terms for patients, doctors, and clinic administrators on HMS Health.',
};

export default function TermsPage() {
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
          Platform Terms
        </Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy sm:text-4xl">
          Terms &amp; Conditions
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          These terms describe how outpatient appointment scheduling, doctor verification, and
          queue tracking operate on {appName}.
        </p>

        <div className="mt-8 space-y-5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">1. Scheduling Role &amp; Medical Disclaimer</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              {appName} is an outpatient appointment booking and clinic queue platform. Displayed
              wait times are live estimates based on clinic throughput and are not guaranteed
              consultation times. This platform does not provide medical diagnosis or emergency
              care.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">2. Doctor Profile Verification</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              Doctors registering on {appName} undergo platform administrator review of submitted
              registration numbers and clinic details before appearing in public search results.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">3. Token Assignment &amp; Cancellations</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-muted-foreground">
              Confirmed bookings receive a sequential session token after server-side payment
              verification. Appointment cancellations, reschedules, and refunds follow the published{' '}
              <Link href="/refund-policy" className="font-medium text-primary hover:underline">
                Cancellation &amp; Refund Policy
              </Link>
              .
            </CardContent>
          </Card>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <Link href="/privacy">View Privacy Policy</Link>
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
