'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarCheck2,
  CreditCard,
  Search,
  Stethoscope,
} from 'lucide-react';
import type { PatientDashboardOverview } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { AppointmentCard } from '@/components/patient/AppointmentCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatCurrencyFromPaise } from '@/lib/format';
import { patientService } from '@/services/patient.service';

export default function PatientOverviewPage() {
  const [overview, setOverview] = useState<PatientDashboardOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await patientService.getDashboard();
      setOverview(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load dashboard overview');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title={overview ? `Welcome back, ${overview.patientName}` : 'Patient Dashboard'}
        subtitle="Track upcoming visits, manage appointments, view receipts, and stay updated."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/patient/queue">
                <Activity className="h-4 w-4 text-primary" />
                <span>Live Queue</span>
              </Link>
            </Button>
            <Button asChild>
              <Link href="/doctors">
                <Search className="h-4 w-4" />
                <span>Find a Doctor</span>
              </Link>
            </Button>
          </div>
        }
      >
        {isLoading ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((idx) => (
                <Card key={idx}>
                  <CardContent className="p-5">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="mt-3 h-8 w-16" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <Skeleton className="h-52 lg:col-span-2" />
              <Skeleton className="h-52" />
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
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Upcoming Visits</span>
                    <CalendarCheck2 className="h-4 w-4 text-primary" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {overview.stats.upcomingAppointments}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Completed Visits</span>
                    <Stethoscope className="h-4 w-4 text-success" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {overview.stats.completedAppointments}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Total Paid</span>
                    <CreditCard className="h-4 w-4 text-navy" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {formatCurrencyFromPaise(overview.stats.totalPaidPaise)}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Unread Alerts</span>
                    <Bell className="h-4 w-4 text-warning" />
                  </div>
                  <div className="tabular-metric mt-2 text-2xl text-navy">
                    {overview.stats.unreadNotifications}
                  </div>
                </CardContent>
              </Card>
            </section>

            <section className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-navy">Next Upcoming Appointment</h2>
                  <Link
                    href="/patient/appointments"
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  >
                    <span>View all appointments →</span>
                  </Link>
                </div>

                {overview.nextAppointment ? (
                  <AppointmentCard appointment={overview.nextAppointment} />
                ) : (
                  <EmptyState
                    icon={<CalendarCheck2 className="h-5 w-5" />}
                    title="No upcoming appointments"
                    description="You have no scheduled consultations at the moment. Browse verified specialists to book your next visit."
                    action={
                      <Button asChild>
                        <Link href="/doctors">Browse Doctors</Link>
                      </Button>
                    }
                  />
                )}
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-navy">Recent Notifications</h2>
                  <Link
                    href="/patient/notifications"
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  >
                    <span>See all</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">
                      Latest booking &amp; receipt updates
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {overview.recentNotifications.length === 0 ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        You have no notifications yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {overview.recentNotifications.map((notif) => (
                          <li key={notif.id} className="py-3 first:pt-1 last:pb-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-medium text-navy">
                                {notif.subject ?? notif.eventType}
                              </p>
                              {!notif.readAt && (
                                <Badge variant="teal" className="px-1.5 py-0 text-[10px]">
                                  New
                                </Badge>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              {notif.body}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>
            </section>
          </div>
        ) : null}
      </PortalShell>
    </AuthGuard>
  );
}
