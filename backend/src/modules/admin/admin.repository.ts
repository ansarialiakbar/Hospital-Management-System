import type { DoctorApprovalStatus } from '@hms/shared';
import { db } from '../../config/db';
import { mapDoctorToDto, type DoctorRecord } from '../doctors/doctors.repository';

export class AdminRepository {
  async listDoctors(filters: { approvalStatus?: DoctorApprovalStatus }) {
    const query = db<DoctorRecord & { email: string; phone: string | null; is_active: boolean }>('doctors')
      .join('users', 'doctors.user_id', 'users.id')
      .select(
        'doctors.*',
        'users.email',
        'users.phone',
        'users.is_active',
      )
      .orderBy('doctors.created_at', 'desc');

    if (filters.approvalStatus) {
      query.where('doctors.approval_status', filters.approvalStatus);
    }

    const rows = await query;
    return rows.map((row) => ({
      ...mapDoctorToDto(row),
      email: row.email,
      phone: row.phone,
      userIsActive: row.is_active,
    }));
  }

  async listAuditLogs(limit = 50) {
    return db('audit_logs')
      .select('id', 'actor_user_id', 'action', 'entity_type', 'entity_id', 'metadata', 'ip_address', 'created_at')
      .orderBy('created_at', 'desc')
      .limit(limit);
  }
}

export const adminRepository = new AdminRepository();
