'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, RefreshCw } from 'lucide-react';
import type { PaginatedResponse, PatientPaymentItem, PatientReceiptData } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatCurrencyFromPaise,
  getPaymentStatusMeta,
  getRefundStatusMeta,
} from '@/lib/format';
import { patientService } from '@/services/patient.service';

export default function PatientPaymentsPage() {
  const [data, setData] = useState<PaginatedResponse<PatientPaymentItem> | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{
    paymentId: string;
    receipt: PatientReceiptData;
  } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [syncingRefundId, setSyncingRefundId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await patientService.listPayments({ page, limit: 10 });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load payment history');
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const handlePreview = async (paymentId: string) => {
    setError(null);
    try {
      const receipt = await patientService.getReceipt(paymentId);
      setPreviewReceipt({ paymentId, receipt });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load receipt');
    }
  };

  const handleDownload = async (paymentId: string, receiptNumber: string | null) => {
    setDownloadingId(paymentId);
    setError(null);
    try {
      await patientService.downloadReceiptHtml(paymentId, receiptNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download receipt');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSyncRefund = async (paymentId: string) => {
    setSyncingRefundId(paymentId);
    setError(null);
    setBanner(null);
    try {
      const res = await patientService.reconcileRefund(paymentId);
      setBanner(
        `Refund status refreshed: ${getPaymentStatusMeta(res.paymentStatus).label}.`,
      );
      await loadPayments();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to check refund status');
    } finally {
      setSyncingRefundId(null);
    }
  };

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="Payment History & Receipts"
        subtitle="Review appointment payments and download official receipts."
      >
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
            <h2 className="text-base font-semibold text-slate-900">No payments recorded yet</h2>
            <p className="mt-1 text-sm text-slate-600">
              Your consultation payments and downloadable receipts will appear here after booking.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking &amp; Receipt</th>
                  <th className="px-4 py-3">Doctor &amp; Clinic</th>
                  <th className="px-4 py-3">Appointment Date</th>
                  <th className="px-4 py-3">Payment Date</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.items.map((payment) => {
                  const statusMeta = getPaymentStatusMeta(payment.status);
                  const appointmentDateLabel = formatAppointmentDate(
                    `${payment.appointmentDate}T00:00:00Z`,
                    'UTC',
                  );
                  const paymentDateLabel = formatAppointmentDate(
                    payment.capturedAt ?? payment.createdAt,
                  );
                  return (
                    <tr key={payment.id}>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-800">
                          {payment.bookingReference}
                        </div>
                        {payment.receiptNumber && (
                          <div className="mt-0.5 font-mono text-[11px] text-teal-700">
                            {payment.receiptNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{payment.doctorName}</div>
                        <div className="text-xs text-slate-500">{payment.clinicName}</div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {appointmentDateLabel}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{paymentDateLabel}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {formatCurrencyFromPaise(payment.amountPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {(() => {
                          const latestRefund = payment.refunds?.[0];
                          if (!latestRefund) return null;
                          return (
                            <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                              <div>
                                {getRefundStatusMeta(latestRefund.status).label} ·{' '}
                                {formatCurrencyFromPaise(latestRefund.amountPaise)}
                              </div>
                              {latestRefund.razorpayRefundId && (
                                <div className="font-mono text-[10px] text-slate-500">
                                  {latestRefund.razorpayRefundId}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {payment.status === 'REFUND_PENDING' && (
                            <button
                              type="button"
                              disabled={syncingRefundId === payment.id}
                              onClick={() => void handleSyncRefund(payment.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${syncingRefundId === payment.id ? 'animate-spin' : ''}`}
                              />
                              Check Refund
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handlePreview(payment.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === payment.id}
                            onClick={() => void handleDownload(payment.id, payment.receiptNumber)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {downloadingId === payment.id ? '...' : 'Receipt'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {data && data.pagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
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

        {previewReceipt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
            <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Payment Receipt</h2>
                  <p className="font-mono text-xs text-slate-500">
                    {previewReceipt.receipt.receiptNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(null)}
                  className="text-sm font-medium text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
              </div>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Booking Reference</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {previewReceipt.receipt.bookingReference}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Appointment Date</dt>
                  <dd className="font-medium text-slate-900">
                    {formatAppointmentDate(
                      `${previewReceipt.receipt.appointmentDate}T00:00:00Z`,
                      'UTC',
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Payment Date</dt>
                  <dd className="text-slate-700">
                    {formatAppointmentDate(
                      previewReceipt.receipt.issuedAt,
                      previewReceipt.receipt.timezone,
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Doctor</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {previewReceipt.receipt.doctorName}
                    {previewReceipt.receipt.specialization
                      ? ` (${previewReceipt.receipt.specialization})`
                      : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Clinic</dt>
                  <dd className="text-right text-slate-700">{previewReceipt.receipt.clinicName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Status</dt>
                  <dd className="font-medium text-slate-900">
                    {getPaymentStatusMeta(previewReceipt.receipt.paymentStatus).label}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Order ID</dt>
                  <dd className="font-mono text-xs text-slate-700">
                    {previewReceipt.receipt.razorpayOrderId}
                  </dd>
                </div>
                {previewReceipt.receipt.razorpayPaymentId && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Payment ID</dt>
                    <dd className="font-mono text-xs text-slate-700">
                      {previewReceipt.receipt.razorpayPaymentId}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <dt>Amount Paid</dt>
                  <dd>{formatCurrencyFromPaise(previewReceipt.receipt.amountPaise)}</dd>
                </div>
              </dl>
              {previewReceipt.receipt.refunds && previewReceipt.receipt.refunds.length > 0 && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="font-semibold text-slate-800">Refund Breakdown</div>
                  <ul className="mt-2 space-y-1.5">
                    {previewReceipt.receipt.refunds.map((refund) => (
                      <li key={refund.id} className="flex items-center justify-between gap-3">
                        <div>
                          <span className="font-medium text-slate-800">
                            {getRefundStatusMeta(refund.status).label}
                          </span>
                          {refund.razorpayRefundId && (
                            <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                              ({refund.razorpayRefundId})
                            </span>
                          )}
                          <div className="text-[11px] text-slate-500">{refund.reason}</div>
                        </div>
                        <span className="font-semibold text-slate-900">
                          {formatCurrencyFromPaise(refund.amountPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(null)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={downloadingId === previewReceipt.paymentId}
                  onClick={() =>
                    void handleDownload(
                      previewReceipt.paymentId,
                      previewReceipt.receipt.receiptNumber,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloadingId === previewReceipt.paymentId
                    ? 'Downloading...'
                    : 'Download Receipt'}
                </button>
              </div>
            </div>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
