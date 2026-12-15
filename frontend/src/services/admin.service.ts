import type {
  DoctorApprovalDecisionInput,
  DoctorApprovalStatus,
  DoctorProfile,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export interface AdminDoctorItem extends DoctorProfile {
  email: string;
  phone: string | null;
  userIsActive: boolean;
}

export const adminService = {
  listDoctors(status?: DoctorApprovalStatus) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return apiFetch<AdminDoctorItem[]>(`/admin/doctors${query}`);
  },
  decideDoctorApproval(doctorId: string, input: DoctorApprovalDecisionInput) {
    return apiFetch<DoctorProfile>(`/admin/doctors/${doctorId}/approval`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
};
