import type {
  AppointmentAuditDetail,
  AvailableRescheduleSession,
  AvailableRescheduleSlot,
  CancelAppointmentOutcome,
  CancellationPolicyPreview,
  PaginatedResponse,
  PatientAppointmentItem,
  PatientCancelAppointmentInput,
  PatientDashboardOverview,
  PatientPaymentItem,
  PatientProfile,
  PatientReceiptData,
  PatientRescheduleAppointmentInput,
  PaymentStatus,
  RefundSummary,
  UpdatePatientProfileInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export const patientService = {
  getDashboard() {
    return apiFetch<PatientDashboardOverview>('/patients/me/dashboard');
  },
  getMyProfile() {
    return apiFetch<PatientProfile>('/patients/me/profile');
  },
  updateMyProfile(input: UpdatePatientProfileInput) {
    return apiFetch<PatientProfile>('/patients/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  listAppointments(params: { scope: 'upcoming' | 'past' | 'all'; page?: number; limit?: number }) {
    const search = new URLSearchParams({
      scope: params.scope,
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 10),
    });
    return apiFetch<PaginatedResponse<PatientAppointmentItem>>(
      `/patients/me/appointments?${search.toString()}`,
    );
  },
  getRescheduleSlots(appointmentId: string) {
    return apiFetch<AvailableRescheduleSlot[]>(
      `/patients/me/appointments/${appointmentId}/reschedule-slots`,
    );
  },
  getRescheduleSessions(appointmentId: string) {
    return apiFetch<AvailableRescheduleSession[]>(
      `/patients/me/appointments/${appointmentId}/reschedule-sessions`,
    );
  },
  getCancellationPreview(appointmentId: string) {
    return apiFetch<CancellationPolicyPreview>(
      `/patients/me/appointments/${appointmentId}/cancellation-preview`,
    );
  },
  getAppointmentHistory(appointmentId: string) {
    return apiFetch<AppointmentAuditDetail>(
      `/patients/me/appointments/${appointmentId}/history`,
    );
  },
  cancelAppointment(appointmentId: string, input: PatientCancelAppointmentInput) {
    return apiFetch<CancelAppointmentOutcome>(
      `/patients/me/appointments/${appointmentId}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  rescheduleAppointment(appointmentId: string, input: PatientRescheduleAppointmentInput) {
    return apiFetch<PatientAppointmentItem>(
      `/patients/me/appointments/${appointmentId}/reschedule`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  listPayments(params: { page?: number; limit?: number } = {}) {
    const search = new URLSearchParams({
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 10),
    });
    return apiFetch<PaginatedResponse<PatientPaymentItem>>(
      `/patients/me/payments?${search.toString()}`,
    );
  },
  getReceipt(paymentId: string) {
    return apiFetch<PatientReceiptData>(`/patients/me/payments/${paymentId}/receipt`);
  },
  reconcileRefund(paymentId: string) {
    return apiFetch<{
      paymentId: string;
      paymentStatus: PaymentStatus;
      refunds: RefundSummary[];
    }>(`/payments/${paymentId}/reconcile-refund`, {
      method: 'POST',
    });
  },
  async downloadReceiptHtml(paymentId: string, receiptNumber: string | null): Promise<void> {
    const response = await fetch(
      `${API_BASE_URL}/patients/me/payments/${paymentId}/receipt?download=true`,
      {
        method: 'GET',
        credentials: 'include',
      },
    );
    if (!response.ok) {
      throw new Error('Unable to download receipt');
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `receipt-${receiptNumber ?? paymentId.slice(0, 8)}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
