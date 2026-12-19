'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  SlidersHorizontal,
  Stethoscope,
  Users,
} from 'lucide-react';
import type { DoctorAppointmentItem, DoctorDashboardOverview } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getDoctorApprovalStatusMeta,
} from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

const APPROVAL_ALERT_VARIANT: Record<string, 'warning' | 'success' | 'destructive' | 'default'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
  SUSPENDED: 'destructive',
};

function AppointmentRow({
  item,
  timezone,
}: {
  item: DoctorAppointmentItem;
  timezone: string;
}) {
  const statusMeta = getAppointmentStatusMeta(item.status);
  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-slate-300 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-muted-foreground">
            {item.bookingReference}
          </span>
          <StatusBadge meta={statusMeta} />
          {item.queueNumber !== null && (
            <Badge variant="navy" className="tabular-nums">
              Token #{item.queueNumber}
            </Badge>
          )}
        </div>
        <div className="mt-1.5 text-sm font-semibold text-navy">{item.patient.fullName}</div>
        <div className="text-xs text-muted-foreground">
          {item.serviceName ?? 'General Consultation'}
          {item.reasonForVisit ? ` · ${item.reasonForVisit}` : ''}
        </div>
      </div>

      <div className="text-left sm:text-right">
        <div className="text-sm font-medium text-foreground">
          {formatAppointmentDate(item.scheduledStartUtc, timezone)}
        </div>
        <div className="text-xs text-muted-foreground">
          {formatAppointmentTimeRange(item.scheduledStartUtc, item.scheduledEndUtc, timezone)}
        </div>
      </div>
    </div>
  );
}

export default function DoctorDashboardPage() {
  const [overview, setOverview] = useState<DoctorDashboardOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await doctorService.getDashboard();
      setOverview(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctor dashboard');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title={overview ? `Welcome, ${overview.doctor.fullName}` : 'Doctor Dashboard'}
        subtitle="Manage your public profile, approval status, daily schedule, and consultations."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/doctor/queue">
                <Activity className="h-4 w-4 text-primary" />
                <span>Live Queue</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/doctor/preview">
                <Eye className="h-4 w-4" />
                <span>Preview Profile</span>
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/doctor/profile">
                <Stethoscope className="h-4 w-4" />
                <span>Edit Profile</span>
              </Link>
            </Button>
          </div>
        }
      >
        {isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-20 w-full rounded-xl" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((idx) => (
                <Card key={idx}>
                  <CardContent className="p-5">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="mt-3 h-8 w-16" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Skeleton className="h-56 w-full rounded-xl" />
              <Skeleton className="h-56 w-full rounded-xl" />
            </div>
          </div>
        ) : error ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{error}</span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void loadDashboard()}
              >
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        ) : overview ? (
          <div className="space-y-8">
            <Alert
              variant={APPROVAL_ALERT_VARIANT[overview.doctor.approvalStatus] ?? 'default'}
              className="py-4"
            >
              <CheckCircle2 className="h-4 w-4" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <AlertTitle className="mb-0 text-sm">
                  Profile Approval Status: {overview.doctor.approvalStatus}
                </AlertTitle>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    meta={getDoctorApprovalStatusMeta(overview.doctor.approvalStatus)}
                  />
                  <span className="font-mono text-xs font-medium">
                    Reg #: {overview.doctor.registrationNumber}
                  </span>
                </div>
              </div>
              <AlertDescription className="mt-1.5 text-xs">
                {overview.doctor.approvalStatus === 'PENDING' && (
                  <p>
                    Complete your qualifications, specialization, and services while an
                    administrator reviews your registration. Only APPROVED profiles appear on the
                    public website.
                  </p>
                )}
                {overview.doctor.approvalStatus === 'APPROVED' && (
                  <p>Your profile is verified and live on the patient-facing directory.</p>
                )}
                {overview.doctor.rejectionReason && (
                  <p className="mt-1 font-medium">
                    Reviewer note: {overview.doctor.rejectionReason}
                  </p>
                )}
              </AlertDescription>
            </Alert>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Today&apos;s Appointments</span>
                    <Clock className="h-4 w-4 text-primary" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {overview.stats.todayAppointments}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Upcoming Visits</span>
                    <CalendarDays className="h-4 w-4 text-info" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {overview.stats.upcomingAppointments}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Completed</span>
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {overview.stats.completedAppointments}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Consultation Earnings</span>
                    <IndianRupee className="h-4 w-4 text-navy" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {formatCurrencyFromPaise(overview.stats.totalEarnedPaise)}
                  </div>
                </CardContent>
              </Card>
            </section>

            <section className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Users className="h-5 w-5 text-primary" />
                    <span>Today&apos;s Appointments</span>
                  </CardTitle>
                  <Link
                    href="/doctor/appointments"
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    View all →
                  </Link>
                </CardHeader>
                <CardContent>
                  {overview.todaySchedule.length === 0 ? (
                    <EmptyState
                      icon={<Clock className="h-5 w-5" />}
                      title="No appointments scheduled for today"
                      description="Confirmed patient visits for today will appear here automatically."
                      action={
                        <Button asChild variant="outline" size="sm">
                          <Link href="/doctor/availability">
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>Configure Availability</span>
                          </Link>
                        </Button>
                      }
                      className="py-7"
                    />
                  ) : (
                    <div className="space-y-3">
                      {overview.todaySchedule.map((item) => (
                        <AppointmentRow
                          key={item.id}
                          item={item}
                          timezone={overview.doctor.timezone}
                        />
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <CalendarDays className="h-5 w-5 text-primary" />
                    <span>Upcoming Appointments</span>
                  </CardTitle>
                  <Link
                    href="/doctor/appointments?scope=upcoming"
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Manage →
                  </Link>
                </CardHeader>
                <CardContent>
                  {overview.upcomingAppointments.length === 0 ? (
                    <EmptyState
                      icon={<CalendarDays className="h-5 w-5" />}
                      title="No upcoming appointments"
                      description="Keep your profile details, fees, and services updated to attract patients."
                      className="py-7"
                    />
                  ) : (
                    <div className="space-y-3">
                      {overview.upcomingAppointments.map((item) => (
                        <AppointmentRow
                          key={item.id}
                          item={item}
                          timezone={overview.doctor.timezone}
                        />
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>
          </div>
        ) : null}
      </PortalShell>
    </AuthGuard>
  );
}
