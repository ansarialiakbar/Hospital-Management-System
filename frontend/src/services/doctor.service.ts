import type {
  CreateDoctorServiceInput,
  DoctorAppointmentItem,
  DoctorCatalogData,
  DoctorDashboardOverview,
  DoctorFullProfile,
  DoctorQualificationInput,
  DoctorQualificationItem,
  DoctorServiceItem,
  DoctorSpecializationItem,
  DoctorSpecializationsSyncInput,
  PaginatedResponse,
  PublicAvailableSlot,
  PublicDoctorDetail,
  PublicDoctorSummary,
  SpecializationItem,
  UpdateDoctorProfileSetupInput,
  UpdateDoctorServiceInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const doctorService = {
  getDashboard() {
    return apiFetch<DoctorDashboardOverview>('/doctor/dashboard');
  },
  getMyProfile() {
    return apiFetch<DoctorFullProfile>('/doctor/profile');
  },
  updateMyProfile(input: UpdateDoctorProfileSetupInput) {
    return apiFetch<DoctorFullProfile>('/doctor/profile', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },
  getCatalog() {
    return apiFetch<DoctorCatalogData>('/doctor/catalog');
  },
  syncSpecializations(input: DoctorSpecializationsSyncInput) {
    return apiFetch<DoctorSpecializationItem[]>('/doctor/specializations', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },
  addQualification(input: DoctorQualificationInput) {
    return apiFetch<DoctorQualificationItem>('/doctor/qualifications', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  deleteQualification(qualificationId: string) {
    return apiFetch<{ deleted: boolean }>(`/doctor/qualifications/${qualificationId}`, {
      method: 'DELETE',
    });
  },
  createService(input: CreateDoctorServiceInput) {
    return apiFetch<DoctorServiceItem>('/doctor/services', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateService(serviceId: string, input: UpdateDoctorServiceInput) {
    return apiFetch<DoctorServiceItem>(`/doctor/services/${serviceId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  deleteService(serviceId: string) {
    return apiFetch<{ deleted: boolean }>(`/doctor/services/${serviceId}`, {
      method: 'DELETE',
    });
  },
  listAppointments(params: {
    scope: 'today' | 'upcoming' | 'history' | 'all';
    page?: number;
    limit?: number;
  }) {
    const search = new URLSearchParams({
      scope: params.scope,
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 10),
    });
    return apiFetch<PaginatedResponse<DoctorAppointmentItem>>(
      `/doctor/appointments?${search.toString()}`,
    );
  },
  listSpecializations() {
    return apiFetch<SpecializationItem[]>('/doctors/specializations');
  },
  listPublicDoctors(params: { q?: string; specialization?: string; city?: string; page?: number } = {}) {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.specialization) search.set('specialization', params.specialization);
    if (params.city) search.set('city', params.city);
    search.set('page', String(params.page ?? 1));
    return apiFetch<PaginatedResponse<PublicDoctorSummary>>(`/doctors?${search.toString()}`);
  },
  getPublicDoctorBySlug(slug: string) {
    return apiFetch<PublicDoctorDetail>(`/doctors/${encodeURIComponent(slug)}`);
  },
  listPublicDoctorSlots(idOrSlug: string, date: string) {
    return apiFetch<PublicAvailableSlot[]>(
      `/doctors/${encodeURIComponent(idOrSlug)}/slots?date=${encodeURIComponent(date)}`,
    );
  },
};
