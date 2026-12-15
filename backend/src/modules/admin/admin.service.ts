import type { DoctorApprovalDecisionInput, DoctorApprovalStatus } from '@hms/shared';
import { db } from '../../config/db';
import { NotFoundError } from '../../utils/errors';
import { mapDoctorToDto, type DoctorRecord } from '../doctors/doctors.repository';
import { dispatchNotificationJob } from '../notifications/notifications.queue';
import { adminRepository } from './admin.repository';

export class AdminService {
  async listDoctors(approvalStatus?: DoctorApprovalStatus) {
    return adminRepository.listDoctors({ approvalStatus });
  }

  async decideDoctorApproval(
    doctorId: string,
    adminUserId: string,
    decision: DoctorApprovalDecisionInput,
    ipAddress: string | null,
  ) {
    const result = await db.transaction(async (trx) => {
      const doctor = await trx<DoctorRecord>('doctors').where({ id: doctorId }).forUpdate().first();
      if (!doctor) {
        throw new NotFoundError('Doctor profile not found');
      }

      const previousStatus = doctor.approval_status;
      const isApproved = decision.status === 'APPROVED';

      const [updated] = await trx<DoctorRecord>('doctors')
        .where({ id: doctorId })
        .update({
          approval_status: decision.status,
          approved_by: adminUserId,
          approved_at: isApproved ? trx.fn.now() : doctor.approved_at,
          rejection_reason: isApproved ? null : decision.rejectionReason ?? null,
        })
        .returning('*');

      if (!updated) {
        throw new NotFoundError('Doctor profile not found');
      }

      await trx('audit_logs').insert({
        actor_user_id: adminUserId,
        action: `DOCTOR_APPROVAL_${decision.status}`,
        entity_type: 'doctor',
        entity_id: doctorId,
        ip_address: ipAddress,
        metadata: JSON.stringify({
          previousStatus,
          newStatus: decision.status,
          rejectionReason: decision.rejectionReason ?? null,
        }),
      });

      const doctorUser = await trx('users').where({ id: doctor.user_id }).select('email').first();
      let notificationId: string | null = null;
      if (doctorUser) {
        const [notif] = await trx('notifications')
          .insert({
            user_id: doctor.user_id,
            channel: 'EMAIL',
            event_type: `DOCTOR_ACCOUNT_${decision.status}`,
            recipient: (doctorUser as { email: string }).email,
            subject: `Doctor Profile Status Updated: ${decision.status}`,
            body: isApproved
              ? 'Your doctor profile has been approved. You can now manage your availability and accept appointments.'
              : `Your doctor profile status is now ${decision.status}. Reason: ${decision.rejectionReason ?? 'See admin feedback.'}`,
            payload: JSON.stringify({ status: decision.status, reason: decision.rejectionReason ?? null }),
            status: 'PENDING',
          })
          .returning('id');
        notificationId = (notif as { id: string }).id;
      }

      return { doctor: mapDoctorToDto(updated), notificationId };
    });

    if (result.notificationId) {
      await dispatchNotificationJob(result.notificationId);
    }

    return result.doctor;
  }

  async listAuditLogs() {
    return adminRepository.listAuditLogs();
  }
}

export const adminService = new AdminService();
