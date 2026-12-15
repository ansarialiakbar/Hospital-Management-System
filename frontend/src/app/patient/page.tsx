'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CalendarCheck2, CreditCard, Stethoscope } from 'lucide-react';
import type { PatientDashboardOverview } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { AppointmentCard } from '@/components/patient/AppointmentCard';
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
          <Link
            href="/doctors"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            Find a Doctor
          </Link>
        }
      >
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="mt-3 rounded-lg bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
            >
              Retry
            </button>
          </div>
        ) : overview ? (
          <div className="space-y-8">
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Upcoming Visits</span>
                  <CalendarCheck2 className="h-4 w-4 text-teal-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {overview.stats.upcomingAppointments}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Completed Visits</span>
                  <Stethoscope className="h-4 w-4 text-emerald-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {overview.stats.completedAppointments}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Total Paid</span>
                  <CreditCard className="h-4 w-4 text-indigo-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {formatCurrencyFromPaise(overview.stats.totalPaidPaise)}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Unread Alerts</span>
                  <Bell className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {overview.stats.unreadNotifications}
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">Next Upcoming Appointment</h2>
                  <Link
                    href="/patient/appointments"
                    className="text-sm font-medium text-teal-700 hover:underline"
                  >
                    View all appointments →
                  </Link>
                </div>

                {overview.nextAppointment ? (
                  <AppointmentCard appointment={overview.nextAppointment} />
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                    <h3 className="text-base font-semibold text-slate-900">
                      No upcoming appointments
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      You have no scheduled consultations at the moment. Browse verified specialists
                      to book your next visit.
                    </p>
                    <Link
                      href="/doctors"
                      className="mt-4 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                    >
                      Browse Doctors
                    </Link>
                  </div>
                )}
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">Recent Notifications</h2>
                  <Link
                    href="/patient/notifications"
                    className="text-sm font-medium text-teal-700 hover:underline"
                  >
                    See all
                  </Link>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  {overview.recentNotifications.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                      You have no notifications yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {overview.recentNotifications.map((notif) => (
                        <li key={notif.id} className="py-3 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-slate-900">
                              {notif.subject ?? notif.eventType}
                            </p>
                            {!notif.readAt && (
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-600" />
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{notif.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </PortalShell>
    </AuthGuard>
  );
}
