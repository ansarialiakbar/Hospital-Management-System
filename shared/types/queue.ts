import type { AppointmentStatus } from './enums';

export const QUEUE_TRANSITION_STATUSES = [
  'ARRIVED',
  'IN_CONSULTATION',
  'COMPLETED',
  'NO_SHOW',
] as const;
export type QueueTransitionStatus = (typeof QUEUE_TRANSITION_STATUSES)[number];

export interface DoctorQueueStateDto {
  doctorId: string;
  queueDate: string;
  isPaused: boolean;
  pauseReason: string | null;
  estimatedConsultationMins: number;
  delayMins: number;
  currentServingToken: number | null;
  nowServingAppointmentId: string | null;
  updatedAt: string;
}

export interface DoctorQueueItemDto {
  appointmentId: string;
  bookingReference: string;
  queueNumber: number | null;
  status: AppointmentStatus;
  patientName: string;
  patientPhone: string | null;
  serviceName: string | null;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  estimatedDurationMins: number;
  checkedInAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  estimatedWaitMins: number | null;
}

export interface DoctorQueueSummaryDto {
  total: number;
  waiting: number;
  arrived: number;
  inConsultation: number;
  completed: number;
  noShow: number;
}

export interface DoctorQueueSnapshotDto {
  state: DoctorQueueStateDto;
  summary: DoctorQueueSummaryDto;
  items: DoctorQueueItemDto[];
  estimateDisclaimer: string;
}

export interface PatientQueueStatusDto {
  appointmentId: string;
  bookingReference: string;
  appointmentDate: string;
  status: AppointmentStatus;
  queueNumber: number | null;
  currentQueuePosition: number | null;
  patientsAhead: number;
  currentServingToken: number | null;
  estimatedWaitMins: number | null;
  estimatedConsultationMins: number;
  delayMins: number;
  isQueuePaused: boolean;
  pauseReason: string | null;
  estimateDisclaimer: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  doctor: {
    id: string;
    fullName: string;
    primarySpecialization: string | null;
    clinicName: string;
    clinicAddress: string;
    city: string;
    timezone: string;
  };
  updatedAt: string;
}
