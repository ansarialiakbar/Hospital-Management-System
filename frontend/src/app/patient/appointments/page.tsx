'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { PaginatedResponse, PatientAppointmentItem } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { AppointmentCard } from '@/components/patient/AppointmentCard';
import { CancelAppointmentModal } from '@/components/patient/CancelAppointmentModal';
import { RescheduleAppointmentModal } from '@/components/patient/RescheduleAppointmentModal';
import { ApiClientError } from '@/lib/api-client';
import { patientService } from '@/services/patient.service';

type AppointmentScope = 'upcoming' | 'past' | 'all';

export default function PatientAppointmentsPage() {
  const [scope, setScope] = useState<AppointmentScope>('upcoming');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedResponse<PatientAppointmentItem> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<PatientAppointmentItem | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<PatientAppointmentItem | null>(null);

  const loadAppointments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await patientService.listAppointments({ scope, page, limit: 10 });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load appointments');
    } finally {
      setIsLoading(false);
    }
  }, [page, scope]);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const handleScopeChange = (nextScope: AppointmentScope) => {
    setScope(nextScope);
    setPage(1);
  };

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="My Appointments"
        subtitle="View upcoming visits, review past consultations, and reschedule or cancel bookings."
      >
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {(['upcoming', 'past', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => handleScopeChange(tab)}
              className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition ${
                scope === tab
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab === 'past' ? 'Previous' : tab}
            </button>
          ))}
        </div>

        {banner && (
          <div className="mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
            {banner}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              {scope === 'upcoming'
                ? 'You have no upcoming appointments'
                : scope === 'past'
                  ? 'No previous appointments found'
                  : 'No appointments booked yet'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              When you book an appointment with a doctor, all date, time, clinic, and status details
              will appear here.
            </p>
            <Link
              href="/doctors"
              className="mt-4 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Find a Doctor
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {data.items.map((appt) => (
              <AppointmentCard
                key={appt.id}
                appointment={appt}
                onCancel={(item) => setCancelTarget(item)}
                onReschedule={(item) => setRescheduleTarget(item)}
              />
            ))}

            {data.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-sm text-slate-600">
                <span>
                  Page {data.pagination.page} of {data.pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= data.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {cancelTarget && (
          <CancelAppointmentModal
            appointment={cancelTarget}
            onClose={() => setCancelTarget(null)}
            onCancelled={(msg) => {
              setCancelTarget(null);
              setBanner(msg);
              void loadAppointments();
            }}
          />
        )}

        {rescheduleTarget && (
          <RescheduleAppointmentModal
            appointment={rescheduleTarget}
            onClose={() => setRescheduleTarget(null)}
            onRescheduled={() => {
              setRescheduleTarget(null);
              setBanner('Appointment rescheduled successfully.');
              void loadAppointments();
            }}
          />
        )}
      </PortalShell>
    </AuthGuard>
  );
}
