'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye } from 'lucide-react';
import type { PaginatedResponse, PatientPaymentItem, PatientReceiptData } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatCurrencyFromPaise,
  getPaymentStatusMeta,
} from '@/lib/format';
import { patientService } from '@/services/patient.service';

export default function PatientPaymentsPage() {
  const [data, setData] = useState<PaginatedResponse<PatientPaymentItem> | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<PatientReceiptData | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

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
    try {
      const receipt = await patientService.getReceipt(paymentId);
      setPreviewReceipt(receipt);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load receipt');
    }
  };

  const handleDownload = async (payment: PatientPaymentItem) => {
    setDownloadingId(payment.id);
    setError(null);
    try {
      await patientService.downloadReceiptHtml(payment.id, payment.receiptNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download receipt');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="Payment History & Receipts"
        subtitle="Review appointment payments and download official receipts."
      >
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
                  <th className="px-4 py-3">Booking Ref</th>
                  <th className="px-4 py-3">Doctor &amp; Clinic</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.items.map((payment) => {
                  const statusMeta = getPaymentStatusMeta(payment.status);
                  return (
                    <tr key={payment.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                        {payment.bookingReference}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{payment.doctorName}</div>
                        <div className="text-xs text-slate-500">{payment.clinicName}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatAppointmentDate(payment.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {formatCurrencyFromPaise(payment.amountPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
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
                            onClick={() => void handleDownload(payment)}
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
                  <p className="font-mono text-xs text-slate-500">{previewReceipt.receiptNumber}</p>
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
                <div className="flex justify-between">
                  <dt className="text-slate-500">Booking Reference</dt>
                  <dd className="font-mono font-semibold">{previewReceipt.bookingReference}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Doctor</dt>
                  <dd className="font-medium">{previewReceipt.doctorName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Clinic</dt>
                  <dd>{previewReceipt.clinicName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Order ID</dt>
                  <dd className="font-mono text-xs">{previewReceipt.razorpayOrderId}</dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
                  <dt>Amount Paid</dt>
                  <dd>{formatCurrencyFromPaise(previewReceipt.amountPaise)}</dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
