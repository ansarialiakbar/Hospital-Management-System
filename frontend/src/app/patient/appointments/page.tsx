'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, LayoutGrid, Search, Table2 } from 'lucide-react';
import type { PaginatedResponse, PatientAppointmentItem } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { AppointmentCard } from '@/components/patient/AppointmentCard';
import { CancelAppointmentModal } from '@/components/patient/CancelAppointmentModal';
import { RescheduleAppointmentModal } from '@/components/patient/RescheduleAppointmentModal';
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
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
  getAppointmentStatusMeta,
  getPaymentStatusMeta,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { patientService } from '@/services/patient.service';

type AppointmentScope = 'upcoming' | 'past' | 'all';
type ViewMode = 'cards' | 'table';

export default function PatientAppointmentsPage() {
  const [scope, setScope] = useState<AppointmentScope>('upcoming');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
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
    setViewMode(nextScope === 'past' ? 'table' : 'cards');
  };

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="My Appointments"
        subtitle="View upcoming visits, review past consultations, and reschedule or cancel bookings."
        actions={
          <Button asChild size="sm">
            <Link href="/doctors">
              <Search className="h-4 w-4" />
              <span>Book New Visit</span>
            </Link>
          </Button>
        }
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/70 p-1">
            {(['upcoming', 'past', 'all'] as const).map((tab) => {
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
                  {tab === 'past' ? 'Previous' : tab}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1">
            <Button
              type="button"
              size="sm"
              aria-pressed={viewMode === 'cards'}
              variant={viewMode === 'cards' ? 'default' : 'ghost'}
              className="h-8 px-2.5 text-xs sm:h-7"
              onClick={() => setViewMode('cards')}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Cards</span>
            </Button>
            <Button
              type="button"
              size="sm"
              aria-pressed={viewMode === 'table'}
              variant={viewMode === 'table' ? 'default' : 'ghost'}
              className="h-8 px-2.5 text-xs sm:h-7"
              onClick={() => setViewMode('table')}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>Table</span>
            </Button>
          </div>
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
          <div className="space-y-4">
            <Skeleton className="h-36 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title={
              scope === 'upcoming'
                ? 'You have no upcoming appointments'
                : scope === 'past'
                  ? 'No previous appointments found'
                  : 'No appointments booked yet'
            }
            description="When you book an appointment with a doctor, all date, time, clinic, and status details will appear here."
            action={
              <Button asChild>
                <Link href="/doctors">Find a Doctor</Link>
              </Button>
            }
          />
        ) : viewMode === 'table' ? (
          <div className="space-y-4">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference &amp; Token</TableHead>
                    <TableHead>Doctor &amp; Clinic</TableHead>
                    <TableHead>Visit Date &amp; Time</TableHead>
                    <TableHead>Fee &amp; Payment</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((appt) => {
                    const statusMeta = getAppointmentStatusMeta(appt.status);
                    const canModify =
                      (appt.status === 'CONFIRMED' || appt.status === 'PENDING_PAYMENT') &&
                      new Date(appt.scheduledStartUtc).getTime() > Date.now();
                    return (
                      <TableRow key={appt.id}>
                        <TableCell>
                          <div className="font-mono text-xs font-semibold text-navy">
                            {appt.bookingReference}
                          </div>
                          {appt.queueNumber !== null && (
                            <Badge variant="navy" className="mt-1">
                              Token #{appt.queueNumber}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-navy">{appt.doctor.fullName}</div>
                          <div className="text-xs text-primary">
                            {appt.doctor.specialization ?? 'General Consultation'}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {appt.doctor.clinicName}, {appt.doctor.city}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-foreground">
                            {formatAppointmentDate(
                              appt.scheduledStartUtc,
                              appt.doctor.timezone,
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatAppointmentTimeRange(
                              appt.scheduledStartUtc,
                              appt.scheduledEndUtc,
                              appt.doctor.timezone,
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold tabular-nums text-navy">
                            {formatCurrencyFromPaise(appt.consultationFeePaise)}
                          </div>
                          {appt.payment && (
                            <div className="mt-1">
                              <StatusBadge meta={getPaymentStatusMeta(appt.payment.status)} />
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge meta={statusMeta} />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/patient/bookings/${appt.id}`}>Details</Link>
                            </Button>
                            {canModify && (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setRescheduleTarget(appt)}
                                >
                                  Reschedule
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="border-red-200 text-destructive hover:bg-red-50"
                                  onClick={() => setCancelTarget(appt)}
                                >
                                  Cancel Appointment
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>

            {data.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-sm text-muted-foreground">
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
              <div className="flex items-center justify-between pt-4 text-sm text-muted-foreground">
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
