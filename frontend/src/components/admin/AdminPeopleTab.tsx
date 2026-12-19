'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  AdminDoctorItem,
  AdminPatientItem,
  DoctorApprovalStatus,
  PaginatedResponse,
} from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import { formatCurrencyFromPaise } from '@/lib/format';
import { adminService } from '@/services/admin.service';

interface AdminPeopleTabProps {
  onMutated?: () => void;
}

export function AdminPeopleTab({ onMutated }: AdminPeopleTabProps) {
  const toast = useToast();
  const [subTab, setSubTab] = useState<'doctors' | 'patients'>('doctors');

  const [doctors, setDoctors] = useState<AdminDoctorItem[]>([]);
  const [docStatus, setDocStatus] = useState<DoctorApprovalStatus | ''>('');
  const [docSearch, setDocSearch] = useState('');
  const [isLoadingDoctors, setIsLoadingDoctors] = useState(true);
  const [busyDoctorId, setBusyDoctorId] = useState<string | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<{
    doctor: AdminDoctorItem;
    status: 'REJECTED' | 'SUSPENDED';
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');

  const [patientsData, setPatientsData] = useState<PaginatedResponse<AdminPatientItem> | null>(
    null,
  );
  const [patientSearch, setPatientSearch] = useState('');
  const [patientPage, setPatientPage] = useState(1);
  const [isLoadingPatients, setIsLoadingPatients] = useState(false);
  const [busyPatientId, setBusyPatientId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const loadDoctors = useCallback(async () => {
    setIsLoadingDoctors(true);
    setError(null);
    try {
      const list = await adminService.listDoctors(
        docStatus || undefined,
        docSearch.trim() || undefined,
      );
      setDoctors(list);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctors');
    } finally {
      setIsLoadingDoctors(false);
    }
  }, [docSearch, docStatus]);

  const loadPatients = useCallback(async () => {
    setIsLoadingPatients(true);
    setError(null);
    try {
      const res = await adminService.listPatients({
        q: patientSearch.trim() || undefined,
        page: patientPage,
        limit: 10,
      });
      setPatientsData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load patients');
    } finally {
      setIsLoadingPatients(false);
    }
  }, [patientPage, patientSearch]);

  useEffect(() => {
    if (subTab === 'doctors') {
      void loadDoctors();
    } else {
      void loadPatients();
    }
  }, [loadDoctors, loadPatients, subTab]);

  const handleApproveDoctor = async (doctorId: string) => {
    setBusyDoctorId(doctorId);
    setError(null);
    try {
      await adminService.decideDoctorApproval(doctorId, { status: 'APPROVED' });
      toast.success('Doctor profile approved');
      await loadDoctors();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to approve';
      setError(msg);
      toast.error('Approval failed', msg);
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleSubmitDecisionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget || !decisionReason.trim()) return;
    setBusyDoctorId(decisionTarget.doctor.id);
    setError(null);
    try {
      await adminService.decideDoctorApproval(decisionTarget.doctor.id, {
        status: decisionTarget.status,
        rejectionReason: decisionReason.trim(),
      });
      toast.success(`Doctor account ${decisionTarget.status.toLowerCase()}`);
      setDecisionTarget(null);
      setDecisionReason('');
      await loadDoctors();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.getReadableMessage() : 'Update failed';
      setError(msg);
      toast.error('Update failed', msg);
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleToggleDoctorActive = async (doc: AdminDoctorItem) => {
    setBusyDoctorId(doc.id);
    setError(null);
    try {
      await adminService.updateDoctorStatus(doc.id, {
        isActive: !doc.userIsActive,
        reason: doc.userIsActive ? 'Deactivated by admin' : 'Reactivated by admin',
      });
      toast.success(doc.userIsActive ? 'Doctor account deactivated' : 'Doctor account activated');
      await loadDoctors();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to update doctor status';
      setError(msg);
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleTogglePatientActive = async (patient: AdminPatientItem) => {
    setBusyPatientId(patient.id);
    setError(null);
    try {
      await adminService.updatePatientStatus(patient.id, {
        isActive: !patient.isActive,
        reason: patient.isActive ? 'Deactivated by admin' : 'Reactivated by admin',
      });
      toast.success(patient.isActive ? 'Patient account deactivated' : 'Patient account activated');
      await loadPatients();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to update patient status';
      setError(msg);
    } finally {
      setBusyPatientId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('doctors')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'doctors' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Doctors &amp; Approvals
          </button>
          <button
            type="button"
            onClick={() => setSubTab('patients')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'patients' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Patients
          </button>
        </div>

        {subTab === 'doctors' ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Search name, reg #, clinic..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <select
              value={docStatus}
              onChange={(e) => setDocStatus(e.target.value as DoctorApprovalStatus | '')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All approval statuses</option>
              <option value="PENDING">Pending Approval</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>
        ) : (
          <input
            type="search"
            value={patientSearch}
            onChange={(e) => {
              setPatientSearch(e.target.value);
              setPatientPage(1);
            }}
            placeholder="Search patient name, email, city..."
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {subTab === 'doctors' ? (
        isLoadingDoctors ? (
          <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ) : doctors.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            No doctor accounts match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Registration #</th>
                  <th className="px-4 py-3">Clinic / City</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {doctors.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{doc.fullName}</div>
                      <div className="text-xs text-slate-500">{doc.email}</div>
                      {doc.primarySpecialization && (
                        <div className="text-xs text-teal-700">{doc.primarySpecialization}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {doc.registrationNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{doc.clinicName}</div>
                      <div className="text-xs text-slate-500">
                        {doc.city}, {doc.state}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                        {doc.approvalStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          doc.userIsActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {doc.userIsActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {doc.approvalStatus !== 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busyDoctorId === doc.id}
                            onClick={() => void handleApproveDoctor(doc.id)}
                            className="rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                          >
                            Approve
                          </button>
                        )}
                        {doc.approvalStatus !== 'REJECTED' && (
                          <button
                            type="button"
                            disabled={busyDoctorId === doc.id}
                            onClick={() => {
                              setDecisionTarget({ doctor: doc, status: 'REJECTED' });
                              setDecisionReason('');
                            }}
                            className="rounded-lg border border-red-300 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        )}
                        {doc.approvalStatus === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busyDoctorId === doc.id}
                            onClick={() => {
                              setDecisionTarget({ doctor: doc, status: 'SUSPENDED' });
                              setDecisionReason('');
                            }}
                            className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => void handleToggleDoctorActive(doc)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {doc.userIsActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : isLoadingPatients ? (
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : !patientsData || patientsData.items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No patient accounts match this search.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Appointments</th>
                  <th className="px-4 py-3">Total Paid</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {patientsData.items.map((pat) => (
                  <tr key={pat.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{pat.fullName}</div>
                      <div className="text-xs text-slate-500">{pat.email}</div>
                      {pat.phone && <div className="text-xs text-slate-400">{pat.phone}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {[pat.city, pat.state].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{pat.totalAppointments}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatCurrencyFromPaise(pat.totalPaidPaise)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          pat.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {pat.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyPatientId === pat.id}
                        onClick={() => void handleTogglePatientActive(pat)}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {pat.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {patientsData.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {patientsData.pagination.page} of {patientsData.pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={patientPage <= 1}
                  onClick={() => setPatientPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={patientPage >= patientsData.pagination.totalPages}
                  onClick={() => setPatientPage((p) => p + 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {decisionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {decisionTarget.status === 'REJECTED' ? 'Reject Doctor Profile' : 'Suspend Doctor'}
            </h3>
            <p className="mt-1 text-sm text-slate-600">{decisionTarget.doctor.fullName}</p>
            <form onSubmit={handleSubmitDecisionModal} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="admin-decision-reason"
                  className="block text-sm font-medium text-slate-700"
                >
                  Reason
                </label>
                <textarea
                  id="admin-decision-reason"
                  required
                  minLength={3}
                  rows={3}
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Provide verification feedback or suspension reason..."
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDecisionTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyDoctorId === decisionTarget.doctor.id}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Confirm {decisionTarget.status}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
