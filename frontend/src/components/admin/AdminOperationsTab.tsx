'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Search } from 'lucide-react';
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
import { Alert, AlertDescription } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getPaymentStatusMeta,
  getRefundStatusMeta,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin.service';

interface AdminOperationsTabProps {
  onMutated?: () => void;
}

const ALL_VALUE = '__ALL__';

export function AdminOperationsTab({ onMutated }: AdminOperationsTabProps) {
  const toast = useToast();
  const [subTab, setSubTab] = useState<'appointments' | 'payments' | 'refunds'>('appointments');
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'default' | 'amount-desc' | 'amount-asc'>('default');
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

  const sortedAppointments = useMemo(() => {
    if (!apptsData) return [];
    if (sortOrder === 'default') return apptsData.items;
    return [...apptsData.items].sort((a, b) =>
      sortOrder === 'amount-desc'
        ? b.consultationFeePaise - a.consultationFeePaise
        : a.consultationFeePaise - b.consultationFeePaise,
    );
  }, [apptsData, sortOrder]);

  const sortedPayments = useMemo(() => {
    if (!paymentsData) return [];
    if (sortOrder === 'default') return paymentsData.items;
    return [...paymentsData.items].sort((a, b) =>
      sortOrder === 'amount-desc' ? b.amountPaise - a.amountPaise : a.amountPaise - b.amountPaise,
    );
  }, [paymentsData, sortOrder]);

  const sortedRefunds = useMemo(() => {
    if (!refundsData) return [];
    if (sortOrder === 'default') return refundsData.items;
    return [...refundsData.items].sort((a, b) =>
      sortOrder === 'amount-desc' ? b.amountPaise - a.amountPaise : a.amountPaise - b.amountPaise,
    );
  }, [refundsData, sortOrder]);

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
        <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted/70 p-1">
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
                setSortOrder('default');
              }}
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition',
                subTab === t.id
                  ? 'bg-card text-navy shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search booking ref, patient, doctor..."
              className="w-60 pl-8"
            />
          </div>

          {subTab === 'appointments' && (
            <Select
              value={apptStatus || ALL_VALUE}
              onValueChange={(val) => {
                setApptStatus(val === ALL_VALUE ? '' : (val as AppointmentStatus));
                setPage(1);
              }}
            >
              <SelectTrigger className="w-48" aria-label="Filter appointment status">
                <SelectValue placeholder="All appointment statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>All appointment statuses</SelectItem>
                <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                <SelectItem value="PENDING_PAYMENT">Payment Pending</SelectItem>
                <SelectItem value="ARRIVED">Checked In</SelectItem>
                <SelectItem value="IN_CONSULTATION">In Consultation</SelectItem>
                <SelectItem value="COMPLETED">Completed</SelectItem>
                <SelectItem value="CANCELLED_BY_PATIENT">Cancelled by Patient</SelectItem>
                <SelectItem value="CANCELLED_BY_DOCTOR">Cancelled by Doctor/Admin</SelectItem>
              </SelectContent>
            </Select>
          )}

          {subTab === 'payments' && (
            <Select
              value={payStatus || ALL_VALUE}
              onValueChange={(val) => {
                setPayStatus(val === ALL_VALUE ? '' : (val as PaymentStatus));
                setPage(1);
              }}
            >
              <SelectTrigger className="w-44" aria-label="Filter payment status">
                <SelectValue placeholder="All payment statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>All payment statuses</SelectItem>
                <SelectItem value="CAPTURED">Paid</SelectItem>
                <SelectItem value="REFUND_PENDING">Refund Pending</SelectItem>
                <SelectItem value="PARTIALLY_REFUNDED">Partially Refunded</SelectItem>
                <SelectItem value="REFUNDED">Refunded</SelectItem>
                <SelectItem value="FAILED">Failed</SelectItem>
              </SelectContent>
            </Select>
          )}

          {subTab === 'refunds' && (
            <Select
              value={refundStatus || ALL_VALUE}
              onValueChange={(val) => {
                setRefundStatus(val === ALL_VALUE ? '' : (val as RefundStatus));
                setPage(1);
              }}
            >
              <SelectTrigger className="w-44" aria-label="Filter refund status">
                <SelectValue placeholder="All refund statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>All refund statuses</SelectItem>
                <SelectItem value="INITIATED">Pending / Initiated</SelectItem>
                <SelectItem value="PROCESSED">Processed</SelectItem>
                <SelectItem value="FAILED">Failed</SelectItem>
              </SelectContent>
            </Select>
          )}

          <Select
            value={sortOrder}
            onValueChange={(val) =>
              setSortOrder(val as 'default' | 'amount-desc' | 'amount-asc')
            }
          >
            <SelectTrigger className="w-40" aria-label="Sort records">
              <SelectValue placeholder="Sort records" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Newest First</SelectItem>
              <SelectItem value="amount-desc">Amount: High to Low</SelectItem>
              <SelectItem value="amount-asc">Amount: Low to High</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : subTab === 'appointments' ? (
        sortedAppointments.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-5 w-5" />}
            title="No appointments found"
            description="No bookings match your search or status filter."
          />
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ref / Date</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Doctor &amp; Clinic</TableHead>
                  <TableHead>Fee / Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedAppointments.map((appt) => {
                  const statusMeta = getAppointmentStatusMeta(appt.status);
                  const canCancel =
                    appt.status === 'PENDING_PAYMENT' ||
                    appt.status === 'CONFIRMED' ||
                    appt.status === 'ARRIVED';
                  return (
                    <TableRow key={appt.id}>
                      <TableCell>
                        <div className="font-mono text-xs font-semibold text-navy">
                          {appt.bookingReference}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatAppointmentDate(`${appt.appointmentDate}T00:00:00Z`, 'UTC')}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-navy">{appt.patientName}</div>
                        <div className="text-xs text-muted-foreground">{appt.patientEmail}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-navy">{appt.doctorName}</div>
                        <div className="text-xs text-muted-foreground">{appt.clinicName}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold tabular-nums text-navy">
                          {formatCurrencyFromPaise(appt.consultationFeePaise)}
                        </div>
                        {appt.paymentStatus && (
                          <div className="text-xs text-muted-foreground">
                            {getPaymentStatusMeta(appt.paymentStatus).label}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusBadge meta={statusMeta} />
                        {appt.refundStatus && (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {getRefundStatusMeta(appt.refundStatus).label}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {canCancel ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 border-red-200 px-2.5 text-xs text-destructive hover:bg-red-50 hover:text-destructive"
                            onClick={() => {
                              setCancelTarget(appt);
                              setCancelReason('');
                              setInitiateRefundFlag(true);
                            }}
                          >
                            Cancel
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )
      ) : subTab === 'payments' ? (
        sortedPayments.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-5 w-5" />}
            title="No payment transactions found"
            description="No payment records match this filter."
          />
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Booking / Receipt</TableHead>
                  <TableHead>Patient / Doctor</TableHead>
                  <TableHead>Gateway IDs</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Refund Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedPayments.map((pay) => {
                  const statusMeta = getPaymentStatusMeta(pay.status);
                  const canTriggerRefund =
                    (pay.status === 'CAPTURED' || pay.status === 'PARTIALLY_REFUNDED') &&
                    pay.refundedAmountPaise < pay.amountPaise;
                  return (
                    <TableRow key={pay.id}>
                      <TableCell>
                        <div className="font-mono text-xs font-semibold text-navy">
                          {pay.bookingReference}
                        </div>
                        {pay.receiptNumber && (
                          <div className="font-mono text-[11px] text-primary">
                            {pay.receiptNumber}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-navy">{pay.patientName}</div>
                        <div className="text-xs text-muted-foreground">{pay.doctorName}</div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        <div>{pay.razorpayOrderId}</div>
                        {pay.razorpayPaymentId && <div>{pay.razorpayPaymentId}</div>}
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums text-navy">
                        {formatCurrencyFromPaise(pay.amountPaise)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge meta={statusMeta} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex gap-1.5">
                          {pay.status === 'REFUND_PENDING' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 border-amber-300 bg-amber-50 px-2.5 text-xs text-amber-900 hover:bg-amber-100"
                              onClick={() => void handleReconcile(pay.id)}
                            >
                              Sync Refund
                            </Button>
                          )}
                          {canTriggerRefund && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => {
                                setRefundModalPayment(pay);
                                setRefundReason('');
                              }}
                            >
                              Refund
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )
      ) : sortedRefunds.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="No refund records found"
          description="Refund requests and processed reversals will appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Booking / Refund ID</TableHead>
                <TableHead>Patient / Doctor</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedRefunds.map((ref) => {
                const statusMeta = getRefundStatusMeta(ref.status);
                return (
                  <TableRow key={ref.id}>
                    <TableCell>
                      <div className="font-mono text-xs font-semibold text-navy">
                        {ref.bookingReference}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {ref.razorpayRefundId ?? ref.id.slice(0, 8)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-navy">{ref.patientName}</div>
                      <div className="text-xs text-muted-foreground">{ref.doctorName}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{ref.reason}</TableCell>
                    <TableCell className="font-semibold tabular-nums text-navy">
                      {formatCurrencyFromPaise(ref.amountPaise)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge meta={statusMeta} />
                    </TableCell>
                    <TableCell className="text-right">
                      {ref.status === 'INITIATED' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 border-amber-300 bg-amber-50 px-2.5 text-xs text-amber-900 hover:bg-amber-100"
                          onClick={() => void handleReconcile(ref.paymentId)}
                        >
                          Sync / Process
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages}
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
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          {cancelTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Admin Cancel Appointment</DialogTitle>
                <DialogDescription>
                  {cancelTarget.bookingReference} · {cancelTarget.patientName} with{' '}
                  {cancelTarget.doctorName}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCancelSubmit} className="space-y-4">
                <FormField label="Reason" htmlFor="admin-cancel-reason" required>
                  <Textarea
                    id="admin-cancel-reason"
                    rows={3}
                    required
                    minLength={3}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Clinic closure, administrative adjustment, etc."
                  />
                </FormField>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={initiateRefundFlag}
                    onCheckedChange={(checked) => setInitiateRefundFlag(checked === true)}
                  />
                  <span>Initiate 100% refund if payment is captured</span>
                </label>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
                    Back
                  </Button>
                  <Button type="submit" variant="destructive" disabled={isSubmitting}>
                    {isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(refundModalPayment)}
        onOpenChange={(open) => {
          if (!open) setRefundModalPayment(null);
        }}
      >
        <DialogContent className="max-w-md">
          {refundModalPayment && (
            <>
              <DialogHeader>
                <DialogTitle>Initiate Manual Refund</DialogTitle>
                <DialogDescription>
                  {refundModalPayment.bookingReference} · Remaining refundable:{' '}
                  {formatCurrencyFromPaise(
                    refundModalPayment.amountPaise - refundModalPayment.refundedAmountPaise,
                  )}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleRefundSubmit} className="space-y-4">
                <FormField label="Refund Reason" htmlFor="admin-refund-reason" required>
                  <Textarea
                    id="admin-refund-reason"
                    rows={3}
                    required
                    minLength={3}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Patient support resolution, duplicate charge..."
                  />
                </FormField>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRefundModalPayment(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? 'Refunding...' : 'Process Refund'}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
