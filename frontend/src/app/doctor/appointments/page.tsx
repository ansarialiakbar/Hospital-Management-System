'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { DoctorAppointmentItem, PaginatedResponse } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import {
  DoctorAuditHistoryModal,
  DoctorCancelAppointmentModal,
  DoctorRescheduleAppointmentModal,
} from '@/components/doctor/DoctorAppointmentModals';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getRefundStatusMeta,
} from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

type DoctorScope = 'today' | 'upcoming' | 'history' | 'all';

export default function DoctorAppointmentsPage() {
  const { session } = useAuth();
  const [scope, setScope] = useState<DoctorScope>('today');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedResponse<DoctorAppointmentItem> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<DoctorAppointmentItem | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<DoctorAppointmentItem | null>(null);
  const [historyAppointmentId, setHistoryAppointmentId] = useState<string | null>(null);

  const timezone = session?.doctorProfile?.timezone ?? 'Asia/Kolkata';

  const loadAppointments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await doctorService.listAppointments({ scope, page, limit: 10 });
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

  const handleScopeChange = (nextScope: DoctorScope) => {
    setScope(nextScope);
    setPage(1);
  };

  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title="Doctor Appointments"
        subtitle="View today's patient queue, upcoming consultations, and full appointment history."
      >
        <div className="mb-6 flex flex-wrap gap-2">
          {(['today', 'upcoming', 'history', 'all'] as const).map((tab) => (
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
              {tab}
            </button>
          ))}
        </div>

        {banner && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {banner}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ) : !data || data.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              No {scope === 'all' ? '' : scope} appointments found
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Patient consultations matching this filter will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Ref / Token</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Service &amp; Reason</th>
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Fee</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.items.map((item) => {
                    const statusMeta = getAppointmentStatusMeta(item.status);
                    const canDoctorReschedule =
                      (item.status === 'CONFIRMED' || item.status === 'PENDING_PAYMENT') &&
                      new Date(item.scheduledEndUtc).getTime() > Date.now();
                    const canDoctorCancel =
                      (item.status === 'CONFIRMED' ||
                        item.status === 'PENDING_PAYMENT' ||
                        item.status === 'ARRIVED') &&
                      new Date(item.scheduledEndUtc).getTime() > Date.now();
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs font-semibold text-slate-700">
                            {item.bookingReference}
                          </div>
                          {item.queueNumber !== null && (
                            <div className="text-xs text-slate-500">Token #{item.queueNumber}</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{item.patient.fullName}</div>
                          <div className="text-xs text-slate-500">
                            Lang: {item.patient.preferredLanguage}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-800">
                            {item.serviceName ?? 'General Consultation'}
                          </div>
                          {item.reasonForVisit && (
                            <div className="max-w-xs truncate text-xs text-slate-500">
                              {item.reasonForVisit}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <div>{formatAppointmentDate(item.scheduledStartUtc, timezone)}</div>
                          <div className="text-xs text-slate-500">
                            {formatAppointmentTimeRange(
                              item.scheduledStartUtc,
                              item.scheduledEndUtc,
                              timezone,
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {formatCurrencyFromPaise(item.consultationFeePaise)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                          {item.refundStatus && (
                            <div className="mt-1">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${getRefundStatusMeta(item.refundStatus).badgeClass}`}
                              >
                                {getRefundStatusMeta(item.refundStatus).label}
                                {item.refundAmountPaise
                                  ? ` · ${formatCurrencyFromPaise(item.refundAmountPaise)}`
                                  : ''}
                              </span>
                            </div>
                          )}
                          {item.cancellationReason && (
                            <div className="mt-1 max-w-[180px] truncate text-[11px] text-slate-500">
                              {item.cancellationReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {canDoctorReschedule && (
                              <button
                                type="button"
                                onClick={() => setRescheduleTarget(item)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Reschedule
                              </button>
                            )}
                            {canDoctorCancel && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(item)}
                                className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setHistoryAppointmentId(item.id)}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              History
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {data.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-sm text-slate-600">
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
          <DoctorCancelAppointmentModal
            appointment={cancelTarget}
            timezone={timezone}
            onClose={() => setCancelTarget(null)}
            onCancelled={(msg) => {
              setCancelTarget(null);
              setBanner(msg);
              void loadAppointments();
            }}
          />
        )}

        {rescheduleTarget && (
          <DoctorRescheduleAppointmentModal
            appointment={rescheduleTarget}
            timezone={timezone}
            onClose={() => setRescheduleTarget(null)}
            onRescheduled={(msg) => {
              setRescheduleTarget(null);
              setBanner(msg);
              void loadAppointments();
            }}
          />
        )}

        {historyAppointmentId && (
          <DoctorAuditHistoryModal
            appointmentId={historyAppointmentId}
            onClose={() => setHistoryAppointmentId(null)}
          />
        )}
      </PortalShell>
    </AuthGuard>
  );
}
