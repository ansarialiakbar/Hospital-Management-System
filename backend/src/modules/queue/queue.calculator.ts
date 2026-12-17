import type {
  AppointmentStatus,
  DoctorQueueItemDto,
  DoctorQueueSummaryDto,
} from '@hms/shared';

export const QUEUE_ESTIMATE_DISCLAIMER =
  'Estimated wait time only — actual consultation timing may vary based on clinical needs and emergencies.';

export interface QueueCalculationEntry {
  appointmentId: string;
  bookingReference: string;
  patientUserId: string;
  queueNumber: number | null;
  status: AppointmentStatus;
  patientName: string;
  patientPhone: string | null;
  serviceName: string | null;
  scheduledStartUtc: Date;
  scheduledEndUtc: Date;
  estimatedDurationMins: number;
  checkedInAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
}

export interface QueueStateConfig {
  estimatedConsultationMins: number;
  delayMins: number;
  isPaused: boolean;
}

export interface CalculatedQueueEntryMeta {
  patientsAhead: number;
  currentQueuePosition: number | null;
  estimatedWaitMins: number | null;
}

export interface ComputedQueueResult {
  orderedItems: DoctorQueueItemDto[];
  entryMetaByAppointmentId: Map<string, CalculatedQueueEntryMeta>;
  summary: DoctorQueueSummaryDto;
  currentServingToken: number | null;
  nowServingAppointmentId: string | null;
  effectiveConsultationMins: number;
}

function compareQueueEntries(a: QueueCalculationEntry, b: QueueCalculationEntry): number {
  const qa = a.queueNumber ?? Number.MAX_SAFE_INTEGER;
  const qb = b.queueNumber ?? Number.MAX_SAFE_INTEGER;
  if (qa !== qb) return qa - qb;
  return a.scheduledStartUtc.getTime() - b.scheduledStartUtc.getTime();
}

function compareActiveWaitingPriority(a: QueueCalculationEntry, b: QueueCalculationEntry): number {
  // Checked-in (ARRIVED) patients take priority over unarrived CONFIRMED patients, then by token #
  const aArrivedRank = a.status === 'ARRIVED' ? 0 : 1;
  const bArrivedRank = b.status === 'ARRIVED' ? 0 : 1;
  if (aArrivedRank !== bArrivedRank) return aArrivedRank - bArrivedRank;
  return compareQueueEntries(a, b);
}

export function computeQueueMetrics(
  entries: QueueCalculationEntry[],
  state: QueueStateConfig,
  now: Date = new Date(),
): ComputedQueueResult {
  const sortedDisplay = [...entries].sort(compareQueueEntries);

  const completedDurations = entries
    .filter((e) => e.status === 'COMPLETED' && e.startedAt && e.completedAt)
    .map((e) => {
      const mins = Math.round((e.completedAt!.getTime() - e.startedAt!.getTime()) / 60_000);
      return Math.min(90, Math.max(5, mins));
    });

  let effectiveConsultationMins = state.estimatedConsultationMins;
  if (completedDurations.length >= 2) {
    const avgCompleted =
      completedDurations.reduce((sum, m) => sum + m, 0) / completedDurations.length;
    effectiveConsultationMins = Math.max(
      5,
      Math.round((state.estimatedConsultationMins + avgCompleted) / 2),
    );
  }

  const inConsultationEntry =
    sortedDisplay.find((e) => e.status === 'IN_CONSULTATION') ?? null;

  let remainingCurrentConsultMins = 0;
  if (inConsultationEntry) {
    const elapsedMins = inConsultationEntry.startedAt
      ? Math.max(0, Math.floor((now.getTime() - inConsultationEntry.startedAt.getTime()) / 60_000))
      : 0;
    remainingCurrentConsultMins = Math.max(2, effectiveConsultationMins - elapsedMins);
  }

  const waitingLine = entries
    .filter((e) => e.status === 'ARRIVED' || e.status === 'CONFIRMED')
    .sort(compareActiveWaitingPriority);

  const entryMetaByAppointmentId = new Map<string, CalculatedQueueEntryMeta>();

  if (inConsultationEntry) {
    entryMetaByAppointmentId.set(inConsultationEntry.appointmentId, {
      patientsAhead: 0,
      currentQueuePosition: 1,
      estimatedWaitMins: 0,
    });
  }

  const hasActiveConsult = inConsultationEntry !== null;
  waitingLine.forEach((entry, index) => {
    const patientsAhead = (hasActiveConsult ? 1 : 0) + index;
    const currentQueuePosition = patientsAhead + 1;
    const estimatedWaitMins = Math.max(
      0,
      (hasActiveConsult ? remainingCurrentConsultMins : 0) +
        index * effectiveConsultationMins +
        Math.max(0, state.delayMins),
    );

    entryMetaByAppointmentId.set(entry.appointmentId, {
      patientsAhead,
      currentQueuePosition,
      estimatedWaitMins,
    });
  });

  const summary: DoctorQueueSummaryDto = {
    total: entries.length,
    waiting: entries.filter((e) => e.status === 'CONFIRMED').length,
    arrived: entries.filter((e) => e.status === 'ARRIVED').length,
    inConsultation: entries.filter((e) => e.status === 'IN_CONSULTATION').length,
    completed: entries.filter((e) => e.status === 'COMPLETED').length,
    noShow: entries.filter((e) => e.status === 'NO_SHOW').length,
  };

  const orderedItems: DoctorQueueItemDto[] = sortedDisplay.map((entry) => {
    const meta = entryMetaByAppointmentId.get(entry.appointmentId);
    return {
      appointmentId: entry.appointmentId,
      bookingReference: entry.bookingReference,
      queueNumber: entry.queueNumber,
      status: entry.status,
      patientName: entry.patientName,
      patientPhone: entry.patientPhone,
      serviceName: entry.serviceName,
      scheduledStartUtc: entry.scheduledStartUtc.toISOString(),
      scheduledEndUtc: entry.scheduledEndUtc.toISOString(),
      estimatedDurationMins: entry.estimatedDurationMins,
      checkedInAt: entry.checkedInAt ? entry.checkedInAt.toISOString() : null,
      startedAt: entry.startedAt ? entry.startedAt.toISOString() : null,
      completedAt: entry.completedAt ? entry.completedAt.toISOString() : null,
      estimatedWaitMins: meta?.estimatedWaitMins ?? null,
    };
  });

  return {
    orderedItems,
    entryMetaByAppointmentId,
    summary,
    currentServingToken: inConsultationEntry?.queueNumber ?? null,
    nowServingAppointmentId: inConsultationEntry?.appointmentId ?? null,
    effectiveConsultationMins,
  };
}
