'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { DoctorQueueSnapshotDto, QueueTransitionStatus } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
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
import { formatAppointmentTimeRange, getAppointmentStatusMeta } from '@/lib/format';
import { createRealtimeSocket } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { queueService } from '@/services/queue.service';

export function DoctorQueueConsoleClient() {
  const { session } = useAuth();
  const toast = useToast();

  const [snapshot, setSnapshot] = useState<DoctorQueueSnapshotDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [consultMinsInput, setConsultMinsInput] = useState('15');
  const [delayMinsInput, setDelayMinsInput] = useState('0');
  const [pauseReasonInput, setPauseReasonInput] = useState('');

  const timezone = session?.doctorProfile?.timezone ?? 'Asia/Kolkata';

  const applySnapshot = useCallback((next: DoctorQueueSnapshotDto) => {
    setSnapshot(next);
    setConsultMinsInput(String(next.state.estimatedConsultationMins));
    setDelayMinsInput(String(next.state.delayMins));
    setPauseReasonInput(next.state.pauseReason ?? '');
  }, []);

  const loadQueue = useCallback(async () => {
    setError(null);
    try {
      const data = await queueService.getDoctorTodayQueue();
      applySnapshot(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to load live queue',
      );
    } finally {
      setIsLoading(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    let socket: ReturnType<typeof createRealtimeSocket> | null = null;
    try {
      socket = createRealtimeSocket();
      socket.on('queue:updated', () => {
        void loadQueue();
      });
    } catch {
      // Fallback polling covers environments where WebSocket initialization fails
    }

    const fallbackTimer = setInterval(() => {
      void loadQueue();
    }, 30_000);

    return () => {
      clearInterval(fallbackTimer);
      socket?.disconnect();
    };
  }, [loadQueue]);

  const handleStatusTransition = async (appointmentId: string, status: QueueTransitionStatus) => {
    setBusyId(appointmentId);
    try {
      const next = await queueService.transitionAppointmentStatus(appointmentId, { status });
      applySnapshot(next);
      toast.success('Queue updated', `Patient marked as ${status.replace(/_/g, ' ').toLowerCase()}.`);
    } catch (err) {
      toast.error(
        'Action blocked',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to update patient status.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveToNext = async () => {
    setIsAdvancing(true);
    try {
      const res = await queueService.moveToNextPatient(snapshot?.state.queueDate);
      applySnapshot(res.snapshot);
      if (res.nextAppointmentId) {
        toast.success('Moved to next patient', 'Next waiting patient is now in consultation.');
      } else {
        toast.info('Queue updated', 'No additional waiting patients remaining in today’s queue.');
      }
    } catch (err) {
      toast.error(
        'Could not advance queue',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Please try again.',
      );
    } finally {
      setIsAdvancing(false);
    }
  };

  const handleTogglePause = async () => {
    if (!snapshot) return;
    setIsSavingSettings(true);
    try {
      const nextPaused = !snapshot.state.isPaused;
      const next = await queueService.updateDoctorQueueSettings({
        queueDate: snapshot.state.queueDate,
        isPaused: nextPaused,
        pauseReason: nextPaused ? pauseReasonInput.trim() || 'Temporary pause / emergency' : null,
      });
      applySnapshot(next);
      toast.info(nextPaused ? 'Queue paused' : 'Queue resumed');
    } catch (err) {
      toast.error(
        'Update failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to toggle queue.',
      );
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveTimingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot) return;
    setIsSavingSettings(true);
    try {
      const next = await queueService.updateDoctorQueueSettings({
        queueDate: snapshot.state.queueDate,
        estimatedConsultationMins: Number(consultMinsInput),
        delayMins: Number(delayMinsInput),
        pauseReason: snapshot.state.isPaused ? pauseReasonInput.trim() || null : undefined,
        notifyDelayPatients: true,
      });
      applySnapshot(next);
      toast.success('Timing updated', 'Estimated wait times refreshed for all waiting patients.');
    } catch (err) {
      toast.error(
        'Validation failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Invalid timing values.',
      );
    } finally {
      setIsSavingSettings(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          <span>{error ?? 'Unable to load queue console'}</span>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void loadQueue()}
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {snapshot.state.isPaused && (
        <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-3">
          <AlertTriangle className="h-4 w-4" />
          <div className="flex-1">
            <AlertTitle className="text-sm">Queue Currently Paused</AlertTitle>
            <AlertDescription className="text-xs">
              {snapshot.state.pauseReason ?? 'Consultations are temporarily paused.'}
            </AlertDescription>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleTogglePause()}
            disabled={isSavingSettings}
            className="bg-amber-700 text-white hover:bg-amber-800"
          >
            <PlayCircle className="h-4 w-4" />
            <span>Resume Queue</span>
          </Button>
        </Alert>
      )}

      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Today', value: snapshot.summary.total, accent: 'text-navy' },
          { label: 'Confirmed', value: snapshot.summary.waiting, accent: 'text-primary' },
          { label: 'Arrived', value: snapshot.summary.arrived, accent: 'text-info' },
          { label: 'In Consult', value: snapshot.summary.inConsultation, accent: 'text-navy' },
          { label: 'Completed', value: snapshot.summary.completed, accent: 'text-success' },
          { label: 'No-Show', value: snapshot.summary.noShow, accent: 'text-muted-foreground' },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {stat.label}
              </div>
              <div className={cn('tabular-metric mt-1 text-2xl', stat.accent)}>{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardContent className="grid gap-4 p-5 lg:grid-cols-12">
          <div className="flex flex-wrap items-center gap-2.5 lg:col-span-5">
            <Button type="button" onClick={() => void handleMoveToNext()} disabled={isAdvancing}>
              <ArrowRight className="h-4 w-4" />
              <span>{isAdvancing ? 'Advancing...' : 'Move to Next Patient'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => void handleTogglePause()}
              disabled={isSavingSettings}
              className={
                snapshot.state.isPaused
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }
            >
              {snapshot.state.isPaused ? (
                <>
                  <PlayCircle className="h-4 w-4" />
                  <span>Resume Queue</span>
                </>
              ) : (
                <>
                  <PauseCircle className="h-4 w-4" />
                  <span>Pause Queue</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadQueue()}
              aria-label="Refresh queue"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync</span>
            </Button>
          </div>

          <form
            onSubmit={handleSaveTimingSettings}
            className="flex flex-wrap items-end gap-3 lg:col-span-7 lg:justify-end"
          >
            <FormField label="Est. Consult (mins)" htmlFor="consult-mins" className="w-28">
              <Input
                id="consult-mins"
                type="number"
                min={5}
                max={120}
                value={consultMinsInput}
                onChange={(e) => setConsultMinsInput(e.target.value)}
              />
            </FormField>

            <FormField label="Delay (mins)" htmlFor="delay-mins" className="w-24">
              <Input
                id="delay-mins"
                type="number"
                min={0}
                max={240}
                value={delayMinsInput}
                onChange={(e) => setDelayMinsInput(e.target.value)}
              />
            </FormField>

            <FormField label="Delay / Pause Note" htmlFor="pause-reason" className="w-48">
              <Input
                id="pause-reason"
                type="text"
                maxLength={300}
                placeholder="e.g. Emergency procedure"
                value={pauseReasonInput}
                onChange={(e) => setPauseReasonInput(e.target.value)}
              />
            </FormField>

            <Button type="submit" variant="outline" size="sm" disabled={isSavingSettings}>
              {isSavingSettings ? 'Saving...' : 'Update Timing'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {snapshot.items.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No confirmed patients in today's queue"
          description={`Confirmed appointments for ${snapshot.state.queueDate} will appear here with token numbers and live queue controls.`}
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Token / Ref</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Slot Time</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Est. Wait</TableHead>
                <TableHead className="text-right">Queue Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {snapshot.items.map((item) => {
                const statusMeta = getAppointmentStatusMeta(item.status);
                const isRowBusy = busyId === item.appointmentId;
                return (
                  <TableRow
                    key={item.appointmentId}
                    className={
                      item.status === 'IN_CONSULTATION' ? 'bg-accent/35' : undefined
                    }
                  >
                    <TableCell>
                      <div className="tabular-metric text-base font-bold text-navy">
                        #{item.queueNumber ?? '—'}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.bookingReference}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold text-navy">{item.patientName}</div>
                      {item.serviceName && (
                        <div className="text-xs text-muted-foreground">{item.serviceName}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {formatAppointmentTimeRange(
                        item.scheduledStartUtc,
                        item.scheduledEndUtc,
                        timezone,
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge meta={statusMeta} />
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {item.status === 'IN_CONSULTATION' ? (
                        <Badge variant="navy">Now Serving</Badge>
                      ) : item.estimatedWaitMins !== null ? (
                        <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-muted-foreground" />~
                          {item.estimatedWaitMins} mins
                        </span>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {item.status === 'CONFIRMED' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isRowBusy}
                            onClick={() =>
                              void handleStatusTransition(item.appointmentId, 'ARRIVED')
                            }
                            className="h-7 border-sky-200 bg-sky-50 px-2.5 text-xs text-sky-900 hover:bg-sky-100"
                          >
                            Mark Arrived
                          </Button>
                        )}
                        {(item.status === 'CONFIRMED' || item.status === 'ARRIVED') && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isRowBusy}
                              onClick={() =>
                                void handleStatusTransition(item.appointmentId, 'IN_CONSULTATION')
                              }
                              className="h-7 border-teal-200 bg-accent px-2.5 text-xs text-navy hover:bg-accent/80"
                            >
                              Start Consult
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isRowBusy}
                              onClick={() =>
                                void handleStatusTransition(item.appointmentId, 'NO_SHOW')
                              }
                              className="h-7 px-2.5 text-xs"
                            >
                              No-Show
                            </Button>
                          </>
                        )}
                        {(item.status === 'IN_CONSULTATION' || item.status === 'ARRIVED') && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isRowBusy}
                            onClick={() =>
                              void handleStatusTransition(item.appointmentId, 'COMPLETED')
                            }
                            className="h-7 border-emerald-200 bg-emerald-50 px-2.5 text-xs text-emerald-900 hover:bg-emerald-100"
                          >
                            Complete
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
      )}

      <p className="text-xs text-muted-foreground">{snapshot.estimateDisclaimer}</p>
    </div>
  );
}
