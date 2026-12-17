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
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentTimeRange, getAppointmentStatusMeta } from '@/lib/format';
import { createRealtimeSocket } from '@/lib/socket';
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
        <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p>{error ?? 'Unable to load queue console'}</p>
        <button
          type="button"
          onClick={() => void loadQueue()}
          className="mt-3 rounded-lg bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {snapshot.state.isPaused && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold">Queue Currently Paused</p>
              <p className="text-xs text-amber-800">
                {snapshot.state.pauseReason ?? 'Consultations are temporarily paused.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleTogglePause()}
            disabled={isSavingSettings}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <PlayCircle className="h-4 w-4" />
            Resume Queue
          </button>
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Today', value: snapshot.summary.total, accent: 'text-slate-900' },
          { label: 'Confirmed', value: snapshot.summary.waiting, accent: 'text-teal-700' },
          { label: 'Arrived', value: snapshot.summary.arrived, accent: 'text-sky-700' },
          { label: 'In Consult', value: snapshot.summary.inConsultation, accent: 'text-indigo-700' },
          { label: 'Completed', value: snapshot.summary.completed, accent: 'text-emerald-700' },
          { label: 'No-Show', value: snapshot.summary.noShow, accent: 'text-slate-600' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {stat.label}
            </div>
            <div className={`mt-1 text-2xl font-bold ${stat.accent}`}>{stat.value}</div>
          </div>
        ))}
      </section>

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-12">
        <div className="flex flex-wrap items-center gap-3 lg:col-span-5">
          <button
            type="button"
            onClick={() => void handleMoveToNext()}
            disabled={isAdvancing}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            <ArrowRight className="h-4 w-4" />
            {isAdvancing ? 'Advancing...' : 'Move to Next Patient'}
          </button>

          <button
            type="button"
            onClick={() => void handleTogglePause()}
            disabled={isSavingSettings}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
              snapshot.state.isPaused
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            {snapshot.state.isPaused ? (
              <>
                <PlayCircle className="h-4 w-4" />
                Resume Queue
              </>
            ) : (
              <>
                <PauseCircle className="h-4 w-4" />
                Pause Queue
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void loadQueue()}
            aria-label="Refresh queue"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </button>
        </div>

        <form
          onSubmit={handleSaveTimingSettings}
          className="flex flex-wrap items-end gap-3 lg:col-span-7 lg:justify-end"
        >
          <div>
            <label htmlFor="consult-mins" className="block text-[11px] font-medium text-slate-600">
              Est. Consult (mins)
            </label>
            <input
              id="consult-mins"
              type="number"
              min={5}
              max={120}
              value={consultMinsInput}
              onChange={(e) => setConsultMinsInput(e.target.value)}
              className="mt-1 w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="delay-mins" className="block text-[11px] font-medium text-slate-600">
              Delay (mins)
            </label>
            <input
              id="delay-mins"
              type="number"
              min={0}
              max={240}
              value={delayMinsInput}
              onChange={(e) => setDelayMinsInput(e.target.value)}
              className="mt-1 w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pause-reason" className="block text-[11px] font-medium text-slate-600">
              Delay / Pause Note
            </label>
            <input
              id="pause-reason"
              type="text"
              maxLength={300}
              placeholder="e.g. Emergency procedure"
              value={pauseReasonInput}
              onChange={(e) => setPauseReasonInput(e.target.value)}
              className="mt-1 w-48 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isSavingSettings}
            className="rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
          >
            {isSavingSettings ? 'Saving...' : 'Update Timing'}
          </button>
        </form>
      </section>

      {snapshot.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-2 text-base font-semibold text-slate-900">
            No confirmed patients in today&apos;s queue
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Confirmed appointments for {snapshot.state.queueDate} will appear here with token
            numbers and live queue controls.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Token / Ref</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Slot Time</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Est. Wait</th>
                <th className="px-4 py-3 text-right">Queue Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {snapshot.items.map((item) => {
                const statusMeta = getAppointmentStatusMeta(item.status);
                const isRowBusy = busyId === item.appointmentId;
                return (
                  <tr
                    key={item.appointmentId}
                    className={
                      item.status === 'IN_CONSULTATION' ? 'bg-indigo-50/40' : undefined
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="text-base font-bold text-slate-900">
                        #{item.queueNumber ?? '—'}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {item.bookingReference}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{item.patientName}</div>
                      {item.serviceName && (
                        <div className="text-xs text-slate-500">{item.serviceName}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {formatAppointmentTimeRange(
                        item.scheduledStartUtc,
                        item.scheduledEndUtc,
                        timezone,
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.status === 'IN_CONSULTATION' ? (
                        <span className="font-semibold text-indigo-700">Now Serving</span>
                      ) : item.estimatedWaitMins !== null ? (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />~
                          {item.estimatedWaitMins} mins
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {item.status === 'CONFIRMED' && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() =>
                              void handleStatusTransition(item.appointmentId, 'ARRIVED')
                            }
                            className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                          >
                            Mark Arrived
                          </button>
                        )}
                        {(item.status === 'CONFIRMED' || item.status === 'ARRIVED') && (
                          <>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() =>
                                void handleStatusTransition(item.appointmentId, 'IN_CONSULTATION')
                              }
                              className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
                            >
                              Start Consult
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() =>
                                void handleStatusTransition(item.appointmentId, 'NO_SHOW')
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              No-Show
                            </button>
                          </>
                        )}
                        {(item.status === 'IN_CONSULTATION' || item.status === 'ARRIVED') && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() =>
                              void handleStatusTransition(item.appointmentId, 'COMPLETED')
                            }
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Complete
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
      )}

      <p className="text-xs text-slate-500">{snapshot.estimateDisclaimer}</p>
    </div>
  );
}
