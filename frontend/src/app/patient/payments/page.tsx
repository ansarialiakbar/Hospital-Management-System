'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Download, Eye, RefreshCw } from 'lucide-react';
import type { PaginatedResponse, PatientPaymentItem, PatientReceiptData } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
      setBanner(`Refund status refreshed: ${getPaymentStatusMeta(res.paymentStatus).label}.`);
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
          <Alert variant="success" className="mb-4">
            <AlertDescription>{banner}</AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <Skeleton className="h-52 w-full rounded-xl" />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-5 w-5" />}
            title="No payments recorded yet"
            description="Your consultation payments and downloadable receipts will appear here after booking."
          />
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Booking &amp; Receipt</TableHead>
                  <TableHead>Doctor &amp; Clinic</TableHead>
                  <TableHead>Appointment Date</TableHead>
                  <TableHead>Payment Date</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((payment) => {
                  const statusMeta = getPaymentStatusMeta(payment.status);
                  const appointmentDateLabel = formatAppointmentDate(
                    `${payment.appointmentDate}T00:00:00Z`,
                    'UTC',
                  );
                  const paymentDateLabel = formatAppointmentDate(
                    payment.capturedAt ?? payment.createdAt,
                  );
                  const latestRefund = payment.refunds?.[0];
                  return (
                    <TableRow key={payment.id}>
                      <TableCell>
                        <div className="font-mono text-xs font-semibold text-navy">
                          {payment.bookingReference}
                        </div>
                        {payment.receiptNumber && (
                          <div className="mt-0.5 font-mono text-[11px] text-primary">
                            {payment.receiptNumber}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-navy">{payment.doctorName}</div>
                        <div className="text-xs text-muted-foreground">{payment.clinicName}</div>
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        {appointmentDateLabel}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{paymentDateLabel}</TableCell>
                      <TableCell className="font-semibold tabular-nums text-navy">
                        {formatCurrencyFromPaise(payment.amountPaise)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge meta={statusMeta} />
                        {latestRefund && (
                          <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                            <div>
                              {getRefundStatusMeta(latestRefund.status).label} ·{' '}
                              {formatCurrencyFromPaise(latestRefund.amountPaise)}
                            </div>
                            {latestRefund.razorpayRefundId && (
                              <div className="font-mono text-[10px]">
                                {latestRefund.razorpayRefundId}
                              </div>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {payment.status === 'REFUND_PENDING' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={syncingRefundId === payment.id}
                              onClick={() => void handleSyncRefund(payment.id)}
                              className="h-7 border-amber-300 bg-amber-50 px-2.5 text-xs text-amber-900 hover:bg-amber-100"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${syncingRefundId === payment.id ? 'animate-spin' : ''}`}
                              />
                              <span>Check Refund</span>
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => void handlePreview(payment.id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            disabled={downloadingId === payment.id}
                            onClick={() => void handleDownload(payment.id, payment.receiptNumber)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>{downloadingId === payment.id ? '...' : 'Receipt'}</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}

        {data && data.pagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>
              Page {data.pagination.page} of {data.pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}

        <Dialog
          open={Boolean(previewReceipt)}
          onOpenChange={(open) => {
            if (!open) setPreviewReceipt(null);
          }}
        >
          <DialogContent className="max-w-lg">
            {previewReceipt && (
              <>
                <DialogHeader>
                  <DialogTitle>Payment Receipt</DialogTitle>
                  <DialogDescription className="font-mono text-xs">
                    {previewReceipt.receipt.receiptNumber}
                  </DialogDescription>
                </DialogHeader>

                <Separator />

                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Booking Reference</dt>
                    <dd className="font-mono font-semibold text-navy">
                      {previewReceipt.receipt.bookingReference}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Appointment Date</dt>
                    <dd className="font-medium text-foreground">
                      {formatAppointmentDate(
                        `${previewReceipt.receipt.appointmentDate}T00:00:00Z`,
                        'UTC',
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Payment Date</dt>
                    <dd className="text-foreground">
                      {formatAppointmentDate(
                        previewReceipt.receipt.issuedAt,
                        previewReceipt.receipt.timezone,
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Doctor</dt>
                    <dd className="text-right font-medium text-navy">
                      {previewReceipt.receipt.doctorName}
                      {previewReceipt.receipt.specialization
                        ? ` (${previewReceipt.receipt.specialization})`
                        : ''}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Clinic</dt>
                    <dd className="text-right text-foreground">
                      {previewReceipt.receipt.clinicName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>
                      <StatusBadge
                        meta={getPaymentStatusMeta(previewReceipt.receipt.paymentStatus)}
                      />
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Order ID</dt>
                    <dd className="font-mono text-xs text-foreground">
                      {previewReceipt.receipt.razorpayOrderId}
                    </dd>
                  </div>
                  {previewReceipt.receipt.razorpayPaymentId && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Payment ID</dt>
                      <dd className="font-mono text-xs text-foreground">
                        {previewReceipt.receipt.razorpayPaymentId}
                      </dd>
                    </div>
                  )}
                  <Separator />
                  <div className="flex justify-between text-base font-bold text-navy">
                    <dt>Amount Paid</dt>
                    <dd className="tabular-nums">
                      {formatCurrencyFromPaise(previewReceipt.receipt.amountPaise)}
                    </dd>
                  </div>
                </dl>

                {previewReceipt.receipt.refunds && previewReceipt.receipt.refunds.length > 0 && (
                  <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-xs">
                    <div className="font-semibold text-navy">Refund Breakdown</div>
                    <ul className="mt-2 space-y-2">
                      {previewReceipt.receipt.refunds.map((refund) => (
                        <li key={refund.id} className="flex items-center justify-between gap-3">
                          <div>
                            <span className="font-medium text-foreground">
                              {getRefundStatusMeta(refund.status).label}
                            </span>
                            {refund.razorpayRefundId && (
                              <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                                ({refund.razorpayRefundId})
                              </span>
                            )}
                            <div className="text-[11px] text-muted-foreground">{refund.reason}</div>
                          </div>
                          <span className="font-semibold tabular-nums text-navy">
                            {formatCurrencyFromPaise(refund.amountPaise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewReceipt(null)}
                  >
                    Close
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={downloadingId === previewReceipt.paymentId}
                    onClick={() =>
                      void handleDownload(
                        previewReceipt.paymentId,
                        previewReceipt.receipt.receiptNumber,
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {downloadingId === previewReceipt.paymentId
                        ? 'Downloading...'
                        : 'Download Receipt'}
                    </span>
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      </PortalShell>
    </AuthGuard>
  );
}
