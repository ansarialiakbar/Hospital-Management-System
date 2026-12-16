'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { DoctorApprovalStatus } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import { adminService, type AdminDoctorItem } from '@/services/admin.service';

export default function AdminPortalPage() {
  const toast = useToast();
  const [doctors, setDoctors] = useState<AdminDoctorItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<DoctorApprovalStatus | ''>('');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDoctors = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await adminService.listDoctors(statusFilter || undefined);
      setDoctors(list);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctor applications');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  const handleDecision = async (
    doctorId: string,
    status: 'APPROVED' | 'REJECTED' | 'SUSPENDED',
  ) => {
    const rejectionReason =
      status === 'APPROVED'
        ? undefined
        : window.prompt(`Enter reason for ${status.toLowerCase()} status:`) ?? '';

    if (status !== 'APPROVED' && !rejectionReason?.trim()) {
      return;
    }

    setBusyId(doctorId);
    setError(null);
    try {
      await adminService.decideDoctorApproval(doctorId, {
        status,
        rejectionReason: rejectionReason?.trim() || undefined,
      });
      toast.success(`Doctor account ${status.toLowerCase()}`);
      await loadDoctors();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to update doctor status';
      setError(msg);
      toast.error('Approval update failed', msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AuthGuard allowedRoles={['ADMIN']}>
      <PortalShell
        title="Admin Governance Console"
        subtitle="Review medical registration credentials and manage doctor account approvals."
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as DoctorApprovalStatus | '')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All doctor statuses</option>
            <option value="PENDING">Pending Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Loading doctors...
          </div>
        ) : doctors.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            No doctor accounts match this filter.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Registration #</th>
                  <th className="px-4 py-3">Clinic / City</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {doctors.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{doc.fullName}</div>
                      <div className="text-xs text-slate-500">{doc.email}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {doc.registrationNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{doc.clinicName}</div>
                      <div className="text-xs text-slate-500">{doc.city}, {doc.state}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
                        {doc.approvalStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        {doc.approvalStatus !== 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busyId === doc.id}
                            onClick={() => void handleDecision(doc.id, 'APPROVED')}
                            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                          >
                            Approve
                          </button>
                        )}
                        {doc.approvalStatus !== 'REJECTED' && (
                          <button
                            type="button"
                            disabled={busyId === doc.id}
                            onClick={() => void handleDecision(doc.id, 'REJECTED')}
                            className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
