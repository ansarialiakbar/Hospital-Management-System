import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CalendarCheck2,
  CreditCard,
  Search,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { AboutSection } from '@/components/public/AboutSection';
import { SpecialtiesSection } from '@/components/public/SpecialtiesSection';
import { TestimonialsSection } from '@/components/public/TestimonialsSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 outline-none sm:px-6 sm:py-16"
      >
        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
              Verified Specialists · Instant Token Booking · Live Queue
            </Badge>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy sm:text-5xl sm:leading-[1.12]">
              Trusted doctor appointments, transparent scheduling, and live clinic queues.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Book verified doctors by specialization, location, and real-time availability with
              secure Razorpay checkout and instant confirmations.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/doctors">
                  <Search className="h-4 w-4" />
                  <span>Book an Appointment</span>
                </Link>
              </Button>
              <Button asChild variant="navy" size="lg">
                <Link href="/register">Create Patient Account</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/register?role=doctor">Join as a Doctor</Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="border-border/90 bg-card p-6 shadow-elevated">
              <div className="text-xs font-semibold uppercase tracking-wider text-primary">
                Built for Modern Outpatient Care
              </div>
              <div className="mt-4 space-y-4">
                {[
                  {
                    icon: UserCheck,
                    title: 'Admin-Verified Medical Profiles',
                    desc: 'Every doctor license and clinic address is reviewed before listing.',
                  },
                  {
                    icon: CalendarCheck2,
                    title: 'Sequential Clinic Token Queue',
                    desc: 'Pick a clinic session date and receive an automated token upon confirmation.',
                  },
                  {
                    icon: Activity,
                    title: 'Live Waiting Time Updates',
                    desc: 'Track patients ahead and approximate wait estimates in real time.',
                  },
                  {
                    icon: CreditCard,
                    title: 'Protected Checkout & Receipts',
                    desc: 'Server-verified Razorpay payments, downloadable receipts, and policy refunds.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-navy">{item.title}</div>
                        <p className="text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </section>

        <section className="mt-16 grid gap-6 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-3">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                <CalendarCheck2 className="h-4 w-4" />
              </div>
              <CardTitle>Patient Portal</CardTitle>
              <CardDescription>
                Manage your profile, upcoming visits, downloadable payment receipts, and live queue
                wait times.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/patient"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
              >
                <span>Open Patient Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                <Stethoscope className="h-4 w-4" />
              </div>
              <CardTitle>Doctor Portal</CardTitle>
              <CardDescription>
                Set up verified credentials, clinic details, consultation fees, availability, and
                daily queues.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/doctor"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
              >
                <span>Open Doctor Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <CardTitle>Admin Governance</CardTitle>
              <CardDescription>
                Verify medical registrations, approve doctor onboarding, and monitor platform audit
                logs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
              >
                <span>Open Admin Console</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>
        </section>

        <SpecialtiesSection />

        <AboutSection />

        <TestimonialsSection />

        <section
          aria-labelledby="final-cta-heading"
          className="mt-16 rounded-2xl border border-navy/15 bg-navy px-6 py-10 text-navy-foreground shadow-elevated sm:px-10 sm:py-12"
        >
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <h2 id="final-cta-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
                Ready to schedule your next clinic consultation?
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
                Browse admin-verified specialists by availability and clinic location, or register
                your medical practice to accept structured token bookings.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/doctors">
                  <Search className="h-4 w-4" aria-hidden="true" />
                  <span>Book an Appointment</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <Link href="/register?role=doctor">Join as a Doctor</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
