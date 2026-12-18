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
  PublicDoctorSession,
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
  listPublicLocations() {
    return apiFetch<Array<{ city: string; state: string }>>('/doctors/locations');
  },
  listPublicDoctors(
    params: {
      q?: string;
      specialization?: string;
      city?: string;
      location?: string;
      minFeePaise?: number;
      maxFeePaise?: number;
      availability?: 'any' | 'today' | 'next_3_days' | 'next_7_days';
      availableDate?: string;
      sort?: 'experience_desc' | 'fee_asc' | 'fee_desc' | 'next_available';
      page?: number;
    } = {},
  ) {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.specialization) search.set('specialization', params.specialization);
    if (params.city) search.set('city', params.city);
    if (params.location) search.set('location', params.location);
    if (params.minFeePaise !== undefined) search.set('minFeePaise', String(params.minFeePaise));
    if (params.maxFeePaise !== undefined) search.set('maxFeePaise', String(params.maxFeePaise));
    if (params.availability) search.set('availability', params.availability);
    if (params.availableDate) search.set('availableDate', params.availableDate);
    if (params.sort) search.set('sort', params.sort);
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
  listPublicDoctorSessions(idOrSlug: string, date: string) {
    return apiFetch<PublicDoctorSession[]>(
      `/doctors/${encodeURIComponent(idOrSlug)}/sessions?date=${encodeURIComponent(date)}`,
    );
  },
};
