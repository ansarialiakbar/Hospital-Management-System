import type {
  DoctorQueueSnapshotDto,
  PatientQueueStatusDto,
  UpdateDoctorQueueSettingsInput,
  UpdateQueueAppointmentStatusInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const queueService = {
  getDoctorTodayQueue(date?: string) {
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    return apiFetch<DoctorQueueSnapshotDto>(`/queue/doctor/today${query}`);
  },
  transitionAppointmentStatus(appointmentId: string, input: UpdateQueueAppointmentStatusInput) {
    return apiFetch<DoctorQueueSnapshotDto>(`/queue/doctor/appointments/${appointmentId}/status`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  moveToNextPatient(queueDate?: string) {
    return apiFetch<{
      completedAppointmentId: string | null;
      nextAppointmentId: string | null;
      snapshot: DoctorQueueSnapshotDto;
    }>('/queue/doctor/next', {
      method: 'POST',
      body: JSON.stringify(queueDate ? { queueDate } : {}),
    });
  },
  updateDoctorQueueSettings(input: UpdateDoctorQueueSettingsInput) {
    return apiFetch<DoctorQueueSnapshotDto>('/queue/doctor/settings', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  listPatientActiveQueues() {
    return apiFetch<PatientQueueStatusDto[]>('/queue/patient/today');
  },
  getPatientAppointmentQueue(appointmentId: string) {
    return apiFetch<PatientQueueStatusDto>(`/queue/patient/appointments/${appointmentId}`);
  },
};
