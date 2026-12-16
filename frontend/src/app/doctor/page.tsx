'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, CheckCircle2, Clock, IndianRupee, Users } from 'lucide-react';
import type { DoctorAppointmentItem, DoctorDashboardOverview } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
} from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

const APPROVAL_BANNER_STYLES: Record<string, string> = {
  PENDING: 'border-amber-200 bg-amber-50 text-amber-900',
  APPROVED: 'border-teal-200 bg-teal-50 text-teal-900',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-900',
  SUSPENDED: 'border-rose-200 bg-rose-50 text-rose-900',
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
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-slate-500">
            {item.bookingReference}
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
            {statusMeta.label}
          </span>
          {item.queueNumber !== null && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              Token #{item.queueNumber}
            </span>
          )}
        </div>
        <div className="mt-1.5 text-sm font-semibold text-slate-900">{item.patient.fullName}</div>
        <div className="text-xs text-slate-600">
          {item.serviceName ?? 'General Consultation'}
          {item.reasonForVisit ? ` · ${item.reasonForVisit}` : ''}
        </div>
      </div>

      <div className="text-left sm:text-right">
        <div className="text-sm font-medium text-slate-900">
          {formatAppointmentDate(item.scheduledStartUtc, timezone)}
        </div>
        <div className="text-xs text-slate-600">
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
            <Link
              href="/doctor/profile"
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Edit Profile
            </Link>
            <Link
              href="/doctor/preview"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Preview Profile
            </Link>
          </div>
        }
      >
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="mt-3 rounded-lg bg-red-700 px-4 py-1.5 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        ) : overview ? (
          <div className="space-y-8">
            <div
              className={`rounded-2xl border px-5 py-4 text-sm ${
                APPROVAL_BANNER_STYLES[overview.doctor.approvalStatus] ??
                'border-slate-200 bg-white text-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  Profile Approval Status: {overview.doctor.approvalStatus}
                </span>
                <span className="text-xs font-medium">
                  Reg #: {overview.doctor.registrationNumber}
                </span>
              </div>
              {overview.doctor.approvalStatus === 'PENDING' && (
                <p className="mt-1 text-xs">
                  Complete your qualifications, specialization, and services while an administrator
                  reviews your registration. Only APPROVED profiles appear on the public website.
                </p>
              )}
              {overview.doctor.approvalStatus === 'APPROVED' && (
                <p className="mt-1 text-xs">
                  Your profile is verified and live on the patient-facing directory.
                </p>
              )}
              {overview.doctor.rejectionReason && (
                <p className="mt-1 text-xs font-medium">
                  Reviewer note: {overview.doctor.rejectionReason}
                </p>
              )}
            </div>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Today&apos;s Appointments</span>
                  <Clock className="h-4 w-4 text-teal-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {overview.stats.todayAppointments}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Upcoming Visits</span>
                  <CalendarDays className="h-4 w-4 text-sky-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {overview.stats.upcomingAppointments}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Completed</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {overview.stats.completedAppointments}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Consultation Earnings</span>
                  <IndianRupee className="h-4 w-4 text-indigo-700" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {formatCurrencyFromPaise(overview.stats.totalEarnedPaise)}
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                    <Users className="h-5 w-5 text-teal-700" />
                    Today&apos;s Appointments
                  </h2>
                  <Link
                    href="/doctor/appointments"
                    className="text-sm font-medium text-teal-700 hover:underline"
                  >
                    View all →
                  </Link>
                </div>

                {overview.todaySchedule.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                    <p className="text-sm font-medium text-slate-800">
                      No appointments scheduled for today
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Confirmed patient visits for today will appear here automatically.
                    </p>
                  </div>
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
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">Upcoming Appointments</h2>
                  <Link
                    href="/doctor/appointments?scope=upcoming"
                    className="text-sm font-medium text-teal-700 hover:underline"
                  >
                    Manage →
                  </Link>
                </div>

                {overview.upcomingAppointments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                    <p className="text-sm font-medium text-slate-800">No upcoming appointments</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Keep your profile details, fees, and services updated to attract patients.
                    </p>
                  </div>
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
              </div>
            </section>
          </div>
        ) : null}
      </PortalShell>
    </AuthGuard>
  );
}
