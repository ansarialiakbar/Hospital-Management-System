import type {
  AdminAppointmentItem,
  AdminAuditLogItem,
  AdminCancelAppointmentInput,
  AdminCatalogServiceItem,
  AdminClinicItem,
  AdminCreateClinicInput,
  AdminCreateServiceCatalogInput,
  AdminCreateSpecializationInput,
  AdminDashboardOverview,
  AdminDoctorItem,
  AdminDoctorStatusUpdateInput,
  AdminIssueItem,
  AdminPatientItem,
  AdminPaymentTransactionItem,
  AdminRefundItem,
  AdminSpecializationItem,
  AdminUpdateClinicInput,
  AdminUpdateContactSettingsInput,
  AdminUpdateIssueInput,
  AdminUpdateServiceCatalogInput,
  AdminUpdateSpecializationInput,
  AdminUserStatusUpdateInput,
  AppointmentStatus,
  CancelAppointmentOutcome,
  CreateReportedIssueInput,
  DoctorApprovalDecisionInput,
  DoctorApprovalStatus,
  DoctorProfile,
  InitiateRefundInput,
  IssueStatus,
  PaginatedResponse,
  PaymentStatus,
  PublicContactSettings,
  RefundStatus,
  RefundSummary,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export type { AdminDoctorItem };

function buildSearchParams(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const adminService = {
  getDashboard() {
    return apiFetch<AdminDashboardOverview>('/admin/dashboard');
  },

  listDoctors(status?: DoctorApprovalStatus, q?: string) {
    return apiFetch<AdminDoctorItem[]>(`/admin/doctors${buildSearchParams({ status, q })}`);
  },

  decideDoctorApproval(doctorId: string, input: DoctorApprovalDecisionInput) {
    return apiFetch<DoctorProfile>(`/admin/doctors/${doctorId}/approval`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  updateDoctorStatus(doctorId: string, input: AdminDoctorStatusUpdateInput) {
    return apiFetch<DoctorProfile>(`/admin/doctors/${doctorId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  listPatients(params: { q?: string; status?: 'ACTIVE' | 'INACTIVE'; page?: number; limit?: number } = {}) {
    return apiFetch<PaginatedResponse<AdminPatientItem>>(
      `/admin/patients${buildSearchParams(params)}`,
    );
  },

  updatePatientStatus(patientId: string, input: AdminUserStatusUpdateInput) {
    return apiFetch<{ patientId: string; isActive: boolean }>(
      `/admin/patients/${patientId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
  },

  listSpecializations(q?: string) {
    return apiFetch<AdminSpecializationItem[]>(
      `/admin/specializations${buildSearchParams({ q })}`,
    );
  },

  createSpecialization(input: AdminCreateSpecializationInput) {
    return apiFetch<AdminSpecializationItem>('/admin/specializations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateSpecialization(id: string, input: AdminUpdateSpecializationInput) {
    return apiFetch<AdminSpecializationItem>(`/admin/specializations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteSpecialization(id: string) {
    return apiFetch<{ deleted: boolean }>(`/admin/specializations/${id}`, { method: 'DELETE' });
  },

  listServices(q?: string) {
    return apiFetch<AdminCatalogServiceItem[]>(`/admin/services${buildSearchParams({ q })}`);
  },

  createService(input: AdminCreateServiceCatalogInput) {
    return apiFetch<AdminCatalogServiceItem>('/admin/services', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateService(id: string, input: AdminUpdateServiceCatalogInput) {
    return apiFetch<AdminCatalogServiceItem>(`/admin/services/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteService(id: string) {
    return apiFetch<{ deleted: boolean }>(`/admin/services/${id}`, { method: 'DELETE' });
  },

  listClinics(q?: string) {
    return apiFetch<AdminClinicItem[]>(`/admin/clinics${buildSearchParams({ q })}`);
  },

  createClinic(input: AdminCreateClinicInput) {
    return apiFetch<AdminClinicItem>('/admin/clinics', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateClinic(id: string, input: AdminUpdateClinicInput) {
    return apiFetch<AdminClinicItem>(`/admin/clinics/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteClinic(id: string) {
    return apiFetch<{ deleted: boolean }>(`/admin/clinics/${id}`, { method: 'DELETE' });
  },

  listAppointments(
    params: { q?: string; status?: AppointmentStatus; page?: number; limit?: number } = {},
  ) {
    return apiFetch<PaginatedResponse<AdminAppointmentItem>>(
      `/admin/appointments${buildSearchParams(params)}`,
    );
  },

  cancelAppointment(appointmentId: string, input: AdminCancelAppointmentInput) {
    return apiFetch<CancelAppointmentOutcome>(`/admin/appointments/${appointmentId}/cancel`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listPayments(
    params: { q?: string; status?: PaymentStatus; page?: number; limit?: number } = {},
  ) {
    return apiFetch<PaginatedResponse<AdminPaymentTransactionItem>>(
      `/admin/payments${buildSearchParams(params)}`,
    );
  },

  initiateRefund(paymentId: string, input: InitiateRefundInput) {
    return apiFetch<RefundSummary>(`/admin/payments/${paymentId}/refund`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  reconcileRefund(paymentId: string) {
    return apiFetch<{ paymentId: string; paymentStatus: PaymentStatus; refunds: RefundSummary[] }>(
      `/admin/payments/${paymentId}/reconcile-refund`,
      { method: 'POST' },
    );
  },

  listRefunds(params: { q?: string; status?: RefundStatus; page?: number; limit?: number } = {}) {
    return apiFetch<PaginatedResponse<AdminRefundItem>>(
      `/admin/refunds${buildSearchParams(params)}`,
    );
  },

  listIssues(params: { q?: string; status?: IssueStatus; page?: number; limit?: number } = {}) {
    return apiFetch<PaginatedResponse<AdminIssueItem>>(
      `/admin/issues${buildSearchParams(params)}`,
    );
  },

  updateIssue(issueId: string, input: AdminUpdateIssueInput) {
    return apiFetch<AdminIssueItem>(`/admin/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  listAuditLogs(params: { entityType?: string; action?: string; limit?: number } = {}) {
    return apiFetch<AdminAuditLogItem[]>(`/admin/audit-logs${buildSearchParams(params)}`);
  },

  submitIssue(input: CreateReportedIssueInput) {
    return apiFetch<AdminIssueItem>('/issues', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getContactSettings() {
    return apiFetch<PublicContactSettings>('/admin/settings/contact');
  },

  updateContactSettings(input: AdminUpdateContactSettingsInput) {
    return apiFetch<PublicContactSettings>('/admin/settings/contact', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },
};
