'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  AdminAppointmentItem,
  AdminPaymentTransactionItem,
  AdminRefundItem,
  AppointmentStatus,
  PaginatedResponse,
  PaymentStatus,
  RefundStatus,
} from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getPaymentStatusMeta,
  getRefundStatusMeta,
} from '@/lib/format';
import { adminService } from '@/services/admin.service';

interface AdminOperationsTabProps {
  onMutated?: () => void;
}

export function AdminOperationsTab({ onMutated }: AdminOperationsTabProps) {
  const toast = useToast();
  const [subTab, setSubTab] = useState<'appointments' | 'payments' | 'refunds'>('appointments');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [apptStatus, setApptStatus] = useState<AppointmentStatus | ''>('');
  const [payStatus, setPayStatus] = useState<PaymentStatus | ''>('');
  const [refundStatus, setRefundStatus] = useState<RefundStatus | ''>('');

  const [apptsData, setApptsData] = useState<PaginatedResponse<AdminAppointmentItem> | null>(null);
  const [paymentsData, setPaymentsData] =
    useState<PaginatedResponse<AdminPaymentTransactionItem> | null>(null);
  const [refundsData, setRefundsData] = useState<PaginatedResponse<AdminRefundItem> | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [cancelTarget, setCancelTarget] = useState<AdminAppointmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [initiateRefundFlag, setInitiateRefundFlag] = useState(true);

  const [refundModalPayment, setRefundModalPayment] = useState<AdminPaymentTransactionItem | null>(
    null,
  );
  const [refundReason, setRefundReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadCurrent = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const q = search.trim() || undefined;
      if (subTab === 'appointments') {
        setApptsData(
          await adminService.listAppointments({
            q,
            status: apptStatus || undefined,
            page,
            limit: 10,
          }),
        );
      } else if (subTab === 'payments') {
        setPaymentsData(
          await adminService.listPayments({
            q,
            status: payStatus || undefined,
            page,
            limit: 10,
          }),
        );
      } else {
        setRefundsData(
          await adminService.listRefunds({
            q,
            status: refundStatus || undefined,
            page,
            limit: 10,
          }),
        );
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load records');
    } finally {
      setIsLoading(false);
    }
  }, [apptStatus, page, payStatus, refundStatus, search, subTab]);

  useEffect(() => {
    void loadCurrent();
  }, [loadCurrent]);

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const outcome = await adminService.cancelAppointment(cancelTarget.id, {
        reason: cancelReason,
        initiateRefund: initiateRefundFlag,
      });
      toast.success(
        'Appointment cancelled',
        outcome.refundAmountPaise > 0
          ? `Refund of ${formatCurrencyFromPaise(outcome.refundAmountPaise)} (${outcome.refundStatus ?? 'INITIATED'})`
          : undefined,
      );
      setCancelTarget(null);
      setCancelReason('');
      await loadCurrent();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Cancellation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalPayment) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await adminService.initiateRefund(refundModalPayment.id, {
        reason: refundReason,
      });
      toast.success(
        'Refund initiated',
        `${formatCurrencyFromPaise(res.amountPaise)} · ${res.razorpayRefundId ?? res.status}`,
      );
      setRefundModalPayment(null);
      setRefundReason('');
      await loadCurrent();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Refund failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReconcile = async (paymentId: string) => {
    setError(null);
    try {
      const res = await adminService.reconcileRefund(paymentId);
      toast.success(`Refund synced: ${getPaymentStatusMeta(res.paymentStatus).label}`);
      await loadCurrent();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to sync refund');
    }
  };

  const pagination =
    subTab === 'appointments'
      ? apptsData?.pagination
      : subTab === 'payments'
        ? paymentsData?.pagination
        : refundsData?.pagination;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          {(
            [
              { id: 'appointments', label: 'Appointments' },
              { id: 'payments', label: 'Payment Transactions' },
              { id: 'refunds', label: 'Cancellations & Refunds' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setPage(1);
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                subTab === t.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search booking ref, patient, doctor, ID..."
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />

          {subTab === 'appointments' && (
            <select
              value={apptStatus}
              onChange={(e) => {
                setApptStatus(e.target.value as AppointmentStatus | '');
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All appointment statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PENDING_PAYMENT">Payment Pending</option>
              <option value="ARRIVED">Checked In</option>
              <option value="IN_CONSULTATION">In Consultation</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED_BY_PATIENT">Cancelled by Patient</option>
              <option value="CANCELLED_BY_DOCTOR">Cancelled by Doctor/Admin</option>
            </select>
          )}

          {subTab === 'payments' && (
            <select
              value={payStatus}
              onChange={(e) => {
                setPayStatus(e.target.value as PaymentStatus | '');
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All payment statuses</option>
              <option value="CAPTURED">Paid</option>
              <option value="REFUND_PENDING">Refund Pending</option>
              <option value="PARTIALLY_REFUNDED">Partially Refunded</option>
              <option value="REFUNDED">Refunded</option>
              <option value="FAILED">Failed</option>
            </select>
          )}

          {subTab === 'refunds' && (
            <select
              value={refundStatus}
              onChange={(e) => {
                setRefundStatus(e.target.value as RefundStatus | '');
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All refund statuses</option>
              <option value="INITIATED">Pending / Initiated</option>
              <option value="PROCESSED">Processed</option>
              <option value="FAILED">Failed</option>
            </select>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : subTab === 'appointments' ? (
        !apptsData || apptsData.items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No appointments found.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Ref / Date</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Doctor &amp; Clinic</th>
                  <th className="px-4 py-3">Fee / Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {apptsData.items.map((appt) => {
                  const statusMeta = getAppointmentStatusMeta(appt.status);
                  const canCancel =
                    appt.status === 'PENDING_PAYMENT' ||
                    appt.status === 'CONFIRMED' ||
                    appt.status === 'ARRIVED';
                  return (
                    <tr key={appt.id}>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-800">
                          {appt.bookingReference}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatAppointmentDate(`${appt.appointmentDate}T00:00:00Z`, 'UTC')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{appt.patientName}</div>
                        <div className="text-xs text-slate-500">{appt.patientEmail}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{appt.doctorName}</div>
                        <div className="text-xs text-slate-500">{appt.clinicName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {formatCurrencyFromPaise(appt.consultationFeePaise)}
                        </div>
                        {appt.paymentStatus && (
                          <div className="text-xs text-slate-500">
                            {getPaymentStatusMeta(appt.paymentStatus).label}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {appt.refundStatus && (
                          <div className="mt-1 text-[11px] text-slate-600">
                            {getRefundStatusMeta(appt.refundStatus).label}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canCancel ? (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(appt);
                              setCancelReason('');
                              setInitiateRefundFlag(true);
                            }}
                            className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : subTab === 'payments' ? (
        !paymentsData || paymentsData.items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No payment transactions found.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking / Receipt</th>
                  <th className="px-4 py-3">Patient / Doctor</th>
                  <th className="px-4 py-3">Gateway IDs</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Refund Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paymentsData.items.map((pay) => {
                  const statusMeta = getPaymentStatusMeta(pay.status);
                  const canTriggerRefund =
                    (pay.status === 'CAPTURED' || pay.status === 'PARTIALLY_REFUNDED') &&
                    pay.refundedAmountPaise < pay.amountPaise;
                  return (
                    <tr key={pay.id}>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-800">
                          {pay.bookingReference}
                        </div>
                        {pay.receiptNumber && (
                          <div className="font-mono text-[11px] text-teal-700">
                            {pay.receiptNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{pay.patientName}</div>
                        <div className="text-xs text-slate-500">{pay.doctorName}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        <div>{pay.razorpayOrderId}</div>
                        {pay.razorpayPaymentId && <div>{pay.razorpayPaymentId}</div>}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {formatCurrencyFromPaise(pay.amountPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {pay.status === 'REFUND_PENDING' && (
                            <button
                              type="button"
                              onClick={() => void handleReconcile(pay.id)}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                            >
                              Sync Refund
                            </button>
                          )}
                          {canTriggerRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundModalPayment(pay);
                                setRefundReason('');
                              }}
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : !refundsData || refundsData.items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No refund records found.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Booking / Refund ID</th>
                <th className="px-4 py-3">Patient / Doctor</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {refundsData.items.map((ref) => {
                const statusMeta = getRefundStatusMeta(ref.status);
                return (
                  <tr key={ref.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-800">
                        {ref.bookingReference}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {ref.razorpayRefundId ?? ref.id.slice(0, 8)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{ref.patientName}</div>
                      <div className="text-xs text-slate-500">{ref.doctorName}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{ref.reason}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatCurrencyFromPaise(ref.amountPaise)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {ref.status === 'INITIATED' && (
                        <button
                          type="button"
                          onClick={() => void handleReconcile(ref.paymentId)}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                        >
                          Sync / Process
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Admin Cancel Appointment</h3>
            <p className="mt-1 text-sm text-slate-600">
              {cancelTarget.bookingReference} · {cancelTarget.patientName} with{' '}
              {cancelTarget.doctorName}
            </p>
            <form onSubmit={handleCancelSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Reason</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Clinic closure, administrative adjustment, etc."
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={initiateRefundFlag}
                  onChange={(e) => setInitiateRefundFlag(e.target.checked)}
                />
                Initiate 100% refund if payment is captured
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {refundModalPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Initiate Manual Refund</h3>
            <p className="mt-1 text-sm text-slate-600">
              {refundModalPayment.bookingReference} · Remaining refundable:{' '}
              {formatCurrencyFromPaise(
                refundModalPayment.amountPaise - refundModalPayment.refundedAmountPaise,
              )}
            </p>
            <form onSubmit={handleRefundSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Refund Reason</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Patient support resolution, duplicate charge..."
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundModalPayment(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {isSubmitting ? 'Refunding...' : 'Process Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
