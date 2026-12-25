import React from 'react';
import Link from 'next/link';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  FileText,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { BOOKING_HOLD_TTL_MINUTES, CANCELLATION_POLICY } from '@hms/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

const ABOUT_BENEFITS = [
  {
    icon: CalendarCheck2,
    title: 'Easy online appointment booking',
    description:
      'Choose a clinic date and open session in minutes without long phone queues or manual counter visits.',
  },
  {
    icon: Search,
    title: 'Find doctors by specialization and availability',
    description:
      'Filter verified specialists by department, city or clinic location, consultation fee, and upcoming open dates.',
  },
  {
    icon: Clock,
    title: 'Reduce unnecessary hospital visits and waiting time',
    description:
      'Follow your sequential queue token and live wait-time estimate from home before arriving at the clinic.',
  },
  {
    icon: ShieldCheck,
    title: 'Transparent appointment scheduling',
    description:
      'View clear clinic hours, consultation fees, booking hold countdowns, and refund terms before paying.',
  },
  {
    icon: FileText,
    title: 'Convenient access to appointment details',
    description:
      'Review booking references, clinic addresses, downloadable payment receipts, and status updates in one portal.',
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Search Verified Specialists',
    detail: 'Browse admin-approved doctor profiles, qualifications, clinic locations, and fees.',
  },
  {
    step: '02',
    title: 'Select an Available Session',
    detail: 'Pick an upcoming clinic session with real-time server availability checks.',
  },
  {
    step: '03',
    title: 'Verify & Receive Your Token',
    detail: 'Complete server-verified Razorpay checkout and receive an instant token number.',
  },
  {
    step: '04',
    title: 'Track Live Queue Progress',
    detail: 'Monitor patients ahead and estimated wait time updates without page refreshes.',
  },
] as const;

export function AboutSection() {
  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="mt-20 scroll-mt-24 border-t border-border/80 pt-16"
    >
      <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7">
          <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
            About HMS Health
          </Badge>
          <h2
            id="about-heading"
            className="mt-4 text-2xl font-bold tracking-tight text-navy sm:text-4xl sm:leading-[1.15]"
          >
            Making outpatient care more accessible through structured, transparent scheduling.
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
            HMS Health connects patients with verified clinics and specialists through a unified
            online booking and queue-tracking workflow — removing scheduling confusion, reducing
            crowded waiting rooms, and keeping every booking detail organized in one place.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {ABOUT_BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <div
                  key={benefit.title}
                  className="flex items-start gap-3 rounded-xl border border-border/80 bg-card p-4 shadow-card transition-colors hover:border-primary/40"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-navy">{benefit.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {benefit.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/doctors">
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Find a Doctor</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/register">Create Patient Account</Link>
            </Button>
          </div>
        </div>

        <div id="how-it-works" className="scroll-mt-24 lg:col-span-5">
          <Card className="overflow-hidden border-border/90 bg-card shadow-elevated">
            <div className="bg-navy px-6 py-5 text-navy-foreground">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Stethoscope className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold">Care Journey Overview</div>
                    <div className="text-xs text-slate-300">
                      End-to-end outpatient booking flow
                    </div>
                  </div>
                </div>
                <Badge
                  variant="neutral"
                  className="border-white/20 bg-white/10 text-[11px] font-medium text-white"
                >
                  Token Based
                </Badge>
              </div>
            </div>

            <CardContent className="p-6">
              <ol className="space-y-4">
                {WORKFLOW_STEPS.map((item) => (
                  <li key={item.step} className="flex items-start gap-3.5">
                    <span className="tabular-metric flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-primary">
                      {item.step}
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-navy">{item.title}</div>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <Separator className="my-5" />

              <div className="grid grid-cols-2 gap-3 text-left">
                <div className="rounded-lg border border-border/80 bg-muted/40 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>Checkout Hold</span>
                  </div>
                  <div className="tabular-metric mt-1 text-base font-bold text-navy">
                    {BOOKING_HOLD_TTL_MINUTES} mins
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Reserved window during payment
                  </p>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/40 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>Full Refund Window</span>
                  </div>
                  <div className="tabular-metric mt-1 text-base font-bold text-navy">
                    {CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE}h+ prior
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Published cancellation policy
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
