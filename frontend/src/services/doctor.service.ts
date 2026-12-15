import type { DoctorProfile, UpdateDoctorProfileSetupInput } from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const doctorService = {
  getMyProfile() {
    return apiFetch<DoctorProfile>('/doctor/profile');
  },
  updateMyProfile(input: UpdateDoctorProfileSetupInput) {
    return apiFetch<DoctorProfile>('/doctor/profile', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },
};
