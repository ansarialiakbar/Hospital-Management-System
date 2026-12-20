'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { DoctorAppointmentItem, PaginatedResponse } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import {
  DoctorAuditHistoryModal,
  DoctorCancelAppointmentModal,
  DoctorRescheduleAppointmentModal,
} from '@/components/doctor/DoctorAppointmentModals';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getRefundStatusMeta,
} from '@/lib/format';
import { cn } from '@/lib/utils';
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
        <div className="mb-6 inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/70 p-1">
          {(['today', 'upcoming', 'history', 'all'] as const).map((tab) => {
            const active = scope === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                onClick={() => handleScopeChange(tab)}
                className={cn(
                  'min-h-[36px] rounded-lg px-4 py-1.5 text-sm font-semibold capitalize transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-card text-navy shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab}
              </button>
            );
          })}
        </div>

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
            icon={<CalendarDays className="h-5 w-5" />}
            title={`No ${scope === 'all' ? '' : `${scope} `}appointments found`}
            description="Patient consultations matching this filter will appear here."
          />
        ) : (
          <div className="space-y-4">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ref / Token</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Service &amp; Reason</TableHead>
                    <TableHead>Date &amp; Time</TableHead>
                    <TableHead>Fee</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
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
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold text-navy">
                            {item.bookingReference}
                          </div>
                          {item.queueNumber !== null && (
                            <Badge variant="navy" className="mt-1 tabular-nums">
                              Token #{item.queueNumber}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-navy">{item.patient.fullName}</div>
                          <div className="text-xs text-muted-foreground">
                            Lang: {item.patient.preferredLanguage}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-foreground">
                            {item.serviceName ?? 'General Consultation'}
                          </div>
                          {item.reasonForVisit && (
                            <div className="max-w-xs truncate text-xs text-muted-foreground">
                              {item.reasonForVisit}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-foreground">
                            {formatAppointmentDate(item.scheduledStartUtc, timezone)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatAppointmentTimeRange(
                              item.scheduledStartUtc,
                              item.scheduledEndUtc,
                              timezone,
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-semibold tabular-nums text-navy">
                          {formatCurrencyFromPaise(item.consultationFeePaise)}
                        </TableCell>
                        <TableCell>
                          <StatusBadge meta={statusMeta} />
                          {item.refundStatus && (
                            <div className="mt-1">
                              <Badge variant={getRefundStatusMeta(item.refundStatus).tone}>
                                {getRefundStatusMeta(item.refundStatus).label}
                                {item.refundAmountPaise
                                  ? ` · ${formatCurrencyFromPaise(item.refundAmountPaise)}`
                                  : ''}
                              </Badge>
                            </div>
                          )}
                          {item.cancellationReason && (
                            <div className="mt-1 max-w-[180px] truncate text-[11px] text-muted-foreground">
                              {item.cancellationReason}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {canDoctorReschedule && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => setRescheduleTarget(item)}
                              >
                                Reschedule
                              </Button>
                            )}
                            {canDoctorCancel && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 border-red-200 px-2.5 text-xs text-destructive hover:bg-red-50 hover:text-destructive"
                                onClick={() => setCancelTarget(item)}
                              >
                                Cancel
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => setHistoryAppointmentId(item.id)}
                            >
                              History
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>

            {data.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-sm text-muted-foreground">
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
