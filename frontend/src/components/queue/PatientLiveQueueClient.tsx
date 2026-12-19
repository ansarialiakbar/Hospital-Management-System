'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Clock,
  MapPin,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import type { PatientQueueStatusDto } from '@hms/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  getAppointmentStatusMeta,
} from '@/lib/format';
import { createRealtimeSocket } from '@/lib/socket';
import { queueService } from '@/services/queue.service';

export function PatientLiveQueueClient({ appointmentId }: { appointmentId?: string }) {
  const [items, setItems] = useState<PatientQueueStatusDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQueues = useCallback(async () => {
    setError(null);
    try {
      if (appointmentId) {
        const single = await queueService.getPatientAppointmentQueue(appointmentId);
        setItems([single]);
      } else {
        const list = await queueService.listPatientActiveQueues();
        setItems(list);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.getReadableMessage()
          : 'Unable to load live queue status',
      );
    } finally {
      setIsLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    void loadQueues();
  }, [loadQueues]);

  const subscribedIdsKey = items.map((i) => i.appointmentId).join(',');

  useEffect(() => {
    if (!subscribedIdsKey) return;
    let socket: ReturnType<typeof createRealtimeSocket> | null = null;
    try {
      socket = createRealtimeSocket();
      for (const id of subscribedIdsKey.split(',')) {
        if (id) {
          socket.emit('queue:subscribe', { appointmentId: id });
        }
      }
      socket.on('queue:updated', () => {
        void loadQueues();
      });
    } catch {
      // Fallback polling covers environments where WebSocket initialization fails
    }

    const fallbackTimer = setInterval(() => {
      void loadQueues();
    }, 30_000);

    return () => {
      clearInterval(fallbackTimer);
      socket?.disconnect();
    };
  }, [loadQueues, subscribedIdsKey]);

  if (isLoading) {
    return <Skeleton className="h-44 w-full rounded-xl" />;
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="space-y-3">
          <p>{error}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void loadQueues()}
            >
              Retry
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/patient/appointments">Back to My Appointments</Link>
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="No active consultations queued for today"
        description="When you have a confirmed appointment scheduled for today, your live token number, patients ahead, and estimated waiting time will update here automatically."
        action={
          <Button asChild>
            <Link href="/patient/appointments">View Appointments</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-accent/60 px-4 py-2.5 text-xs text-navy">
        <span className="flex items-center gap-2 font-medium">
          <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
          <span>Live updates active — queue status refreshes automatically without reloading.</span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-primary hover:text-primary"
          onClick={() => void loadQueues()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </Button>
      </div>

      {items.map((queue) => {
        const statusMeta = getAppointmentStatusMeta(queue.status);
        return (
          <Card key={queue.appointmentId}>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-muted-foreground">
                      {queue.bookingReference}
                    </span>
                    <StatusBadge meta={statusMeta} />
                  </div>
                  <h2 className="mt-2 flex items-center gap-2 text-lg font-bold text-navy">
                    <Stethoscope className="h-5 w-5 text-primary" />
                    <span>{queue.doctor.fullName}</span>
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {queue.doctor.clinicName}, {queue.doctor.clinicAddress}, {queue.doctor.city}
                    </span>
                  </p>
                </div>

                <div className="text-right text-xs text-muted-foreground">
                  <div className="flex items-center justify-end gap-1.5 font-semibold text-navy">
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    <span>
                      {formatAppointmentDate(queue.scheduledStartUtc, queue.doctor.timezone)}
                    </span>
                  </div>
                  <div className="mt-0.5">
                    {formatAppointmentTimeRange(
                      queue.scheduledStartUtc,
                      queue.scheduledEndUtc,
                      queue.doctor.timezone,
                    )}
                  </div>
                </div>
              </div>

              <Separator className="my-4" />

              {(queue.isQueuePaused || queue.delayMins > 0) && (
                <Alert variant="warning" className="mb-5 py-3 text-xs">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription className="text-xs font-semibold">
                    {queue.isQueuePaused
                      ? `Doctor queue is currently paused${queue.pauseReason ? `: ${queue.pauseReason}` : '.'}`
                      : `Consultations are running approximately ${queue.delayMins} minutes behind schedule.`}
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Your Token Number
                  </div>
                  <div
                    data-testid={`token-number-${queue.appointmentId}`}
                    className="tabular-metric mt-1 text-2xl text-navy"
                  >
                    #{queue.queueNumber ?? '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Current Queue Position
                  </div>
                  <div className="tabular-metric mt-1 text-2xl text-primary">
                    {queue.status === 'IN_CONSULTATION'
                      ? 'In Consultation'
                      : queue.currentQueuePosition !== null
                        ? `#${queue.currentQueuePosition}`
                        : '—'}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    Serving Token:{' '}
                    {queue.currentServingToken !== null
                      ? `#${queue.currentServingToken}`
                      : 'Waiting'}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Patients Ahead
                  </div>
                  <div
                    data-testid={`patients-ahead-${queue.appointmentId}`}
                    className="tabular-metric mt-1 text-2xl text-navy"
                  >
                    {queue.patientsAhead}
                  </div>
                </div>

                <div className="rounded-xl border border-teal-200 bg-accent/70 p-4">
                  <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-navy">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    <span>Estimated Wait (Approx.)</span>
                  </div>
                  <div
                    data-testid={`estimated-wait-${queue.appointmentId}`}
                    className="tabular-metric mt-1 text-2xl text-navy"
                  >
                    {queue.status === 'IN_CONSULTATION'
                      ? 'Your Turn Now'
                      : queue.estimatedWaitMins !== null
                        ? `~${queue.estimatedWaitMins} mins`
                        : 'Completed'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-primary">
                    Avg ~{queue.estimatedConsultationMins} mins/visit
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs text-muted-foreground">{queue.estimateDisclaimer}</p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
