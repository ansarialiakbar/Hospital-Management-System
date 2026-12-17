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
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p>{error}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void loadQueues()}
            className="rounded-lg bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Retry
          </button>
          <Link
            href="/patient/appointments"
            className="rounded-lg border border-rose-300 bg-white px-4 py-1.5 text-xs font-semibold text-rose-900"
          >
            Back to My Appointments
          </Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <Activity className="mx-auto h-8 w-8 text-teal-700" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No active consultations queued for today
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          When you have a confirmed appointment scheduled for today, your live token number,
          patients ahead, and estimated waiting time will update here automatically.
        </p>
        <Link
          href="/patient/appointments"
          className="mt-4 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          View Appointments
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
        <span className="flex items-center gap-2 font-medium">
          <span className="h-2 w-2 animate-pulse rounded-full bg-teal-600" />
          Live updates active — queue status refreshes automatically without reloading.
        </span>
        <button
          type="button"
          onClick={() => void loadQueues()}
          className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {items.map((queue) => {
        const statusMeta = getAppointmentStatusMeta(queue.status);
        return (
          <section
            key={queue.appointmentId}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-500">
                    {queue.bookingReference}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>
                <h2 className="mt-2 flex items-center gap-2 text-lg font-bold text-slate-900">
                  <Stethoscope className="h-5 w-5 text-teal-700" />
                  <span>{queue.doctor.fullName}</span>
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  <span>
                    {queue.doctor.clinicName}, {queue.doctor.clinicAddress}, {queue.doctor.city}
                  </span>
                </p>
              </div>

              <div className="text-right text-xs text-slate-600">
                <div className="flex items-center justify-end gap-1.5 font-semibold text-slate-900">
                  <Calendar className="h-3.5 w-3.5 text-teal-700" />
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

            {(queue.isQueuePaused || queue.delayMins > 0) && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  {queue.isQueuePaused ? (
                    <p className="font-semibold">
                      Doctor queue is currently paused
                      {queue.pauseReason ? `: ${queue.pauseReason}` : '.'}
                    </p>
                  ) : (
                    <p className="font-semibold">
                      Consultations are running approximately {queue.delayMins} minutes behind
                      schedule.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Your Token Number
                </div>
                <div
                  data-testid={`token-number-${queue.appointmentId}`}
                  className="mt-1 text-2xl font-bold text-slate-900"
                >
                  #{queue.queueNumber ?? '—'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Current Queue Position
                </div>
                <div className="mt-1 text-2xl font-bold text-teal-800">
                  {queue.status === 'IN_CONSULTATION'
                    ? 'In Consultation'
                    : queue.currentQueuePosition !== null
                      ? `#${queue.currentQueuePosition}`
                      : '—'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  Serving Token:{' '}
                  {queue.currentServingToken !== null ? `#${queue.currentServingToken}` : 'Waiting'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Patients Ahead
                </div>
                <div
                  data-testid={`patients-ahead-${queue.appointmentId}`}
                  className="mt-1 text-2xl font-bold text-slate-900"
                >
                  {queue.patientsAhead}
                </div>
              </div>

              <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4">
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-teal-800">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Estimated Wait (Approx.)</span>
                </div>
                <div
                  data-testid={`estimated-wait-${queue.appointmentId}`}
                  className="mt-1 text-2xl font-bold text-teal-950"
                >
                  {queue.status === 'IN_CONSULTATION'
                    ? 'Your Turn Now'
                    : queue.estimatedWaitMins !== null
                      ? `~${queue.estimatedWaitMins} mins`
                      : 'Completed'}
                </div>
                <div className="mt-0.5 text-[11px] text-teal-800">
                  Avg ~{queue.estimatedConsultationMins} mins/visit
                </div>
              </div>
            </div>

            <p className="mt-4 text-xs text-slate-500">{queue.estimateDisclaimer}</p>
          </section>
        );
      })}
    </div>
  );
}
