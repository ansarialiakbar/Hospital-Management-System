import type { Knex } from 'knex';
import type {
  AdminAppointmentsQueryInput,
  AdminCancelAppointmentInput,
  AdminCatalogServiceItem,
  AdminClinicItem,
  AdminCreateClinicInput,
  AdminCreateServiceCatalogInput,
  AdminCreateSpecializationInput,
  AdminDashboardOverview,
  AdminDoctorStatusUpdateInput,
  AdminIssuesQueryInput,
  AdminListQueryInput,
  AdminPaymentsQueryInput,
  AdminRefundsQueryInput,
  AdminSpecializationItem,
  AdminUpdateClinicInput,
  AdminUpdateContactSettingsInput,
  AdminUpdateIssueInput,
  AdminUpdateServiceCatalogInput,
  AdminUpdateSpecializationInput,
  AdminUserStatusUpdateInput,
  AppointmentStatus,
  CancelAppointmentOutcome,
  DoctorApprovalDecisionInput,
  DoctorApprovalStatus,
  InitiateRefundInput,
  PublicContactSettings,
  RefundStatus,
} from '@hms/shared';
import { db } from '../../config/db';
import { logger } from '../../config/logger';
import { emitQueueUpdated } from '../../realtime/socket';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { evaluateDoctorCancellationPolicy } from '../../utils/policy';
import { mapDoctorToDto, type DoctorRecord } from '../doctors/doctors.repository';
import { dispatchNotificationJob } from '../notifications/notifications.queue';
import { notificationsRepository } from '../notifications/notifications.repository';
import { notificationsService } from '../notifications/notifications.service';
import { paymentsService } from '../payments/payments.service';
import { adminRepository } from './admin.repository';

interface PgError extends Error {
  code?: string;
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

async function recordAuditLogInTrx(
  trx: Knex.Transaction,
  params: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    ipAddress?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await trx('audit_logs').insert({
    actor_user_id: params.actorUserId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    ip_address: params.ipAddress ?? null,
    metadata: JSON.stringify(params.metadata ?? {}),
  });
}

export class AdminService {
  async getDashboardOverview(): Promise<AdminDashboardOverview> {
    const [stats, pendingDoctorApprovals, issuesPage, recentAuditLogs] = await Promise.all([
      adminRepository.getDashboardStats(),
      adminRepository.listDoctors({ approvalStatus: 'PENDING' }),
      adminRepository.listIssues({ page: 1, limit: 5 }),
      adminRepository.listAuditLogs({ limit: 10 }),
    ]);

    return {
      stats,
      pendingDoctorApprovals,
      recentIssues: issuesPage.items,
      recentAuditLogs,
    };
  }

  async listDoctors(filters: { approvalStatus?: DoctorApprovalStatus; q?: string }) {
    return adminRepository.listDoctors(filters);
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

      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: `DOCTOR_APPROVAL_${decision.status}`,
        entityType: 'doctor',
        entityId: doctorId,
        ipAddress,
        metadata: {
          previousStatus,
          newStatus: decision.status,
          rejectionReason: decision.rejectionReason ?? null,
        },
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
            payload: JSON.stringify({
              status: decision.status,
              reason: decision.rejectionReason ?? null,
            }),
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

  async updateDoctorStatus(
    doctorId: string,
    adminUserId: string,
    input: AdminDoctorStatusUpdateInput,
    ipAddress: string | null,
  ) {
    return db.transaction(async (trx) => {
      const doctor = await trx<DoctorRecord>('doctors').where({ id: doctorId }).forUpdate().first();
      if (!doctor) {
        throw new NotFoundError('Doctor profile not found');
      }

      if (input.isActive !== undefined) {
        await trx('users').where({ id: doctor.user_id }).update({ is_active: input.isActive });
      }

      let updatedDoc = doctor;
      if (input.isAcceptingBookings !== undefined) {
        const [row] = await trx<DoctorRecord>('doctors')
          .where({ id: doctorId })
          .update({ is_accepting_bookings: input.isAcceptingBookings })
          .returning('*');
        if (row) updatedDoc = row;
      }

      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: 'DOCTOR_STATUS_UPDATED',
        entityType: 'doctor',
        entityId: doctorId,
        ipAddress,
        metadata: {
          isActive: input.isActive ?? null,
          isAcceptingBookings: input.isAcceptingBookings ?? null,
          reason: input.reason ?? null,
        },
      });

      return mapDoctorToDto(updatedDoc);
    });
  }

  async listPatients(query: AdminListQueryInput) {
    return adminRepository.listPatients(query);
  }

  async updatePatientStatus(
    patientId: string,
    adminUserId: string,
    input: AdminUserStatusUpdateInput,
    ipAddress: string | null,
  ) {
    return db.transaction(async (trx) => {
      const patient = await trx('patients')
        .where({ id: patientId })
        .forUpdate()
        .first<{ id: string; user_id: string; full_name: string }>('id', 'user_id', 'full_name');
      if (!patient) {
        throw new NotFoundError('Patient record not found');
      }

      await trx('users').where({ id: patient.user_id }).update({ is_active: input.isActive });

      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: input.isActive ? 'PATIENT_ACTIVATED' : 'PATIENT_DEACTIVATED',
        entityType: 'patient',
        entityId: patientId,
        ipAddress,
        metadata: {
          isActive: input.isActive,
          reason: input.reason ?? null,
        },
      });

      return { patientId: patient.id, isActive: input.isActive };
    });
  }

  async listSpecializations(q?: string) {
    return adminRepository.listSpecializations(q);
  }

  async createSpecialization(
    adminUserId: string,
    input: AdminCreateSpecializationInput,
    ipAddress: string | null,
  ): Promise<AdminSpecializationItem> {
    const slug = slugify(input.name);
    if (!slug) {
      throw new BadRequestError('Specialization name must contain alphanumeric characters');
    }

    try {
      return await db.transaction(async (trx) => {
        const [created] = await trx('specializations')
          .insert({
            name: input.name,
            slug,
            description: input.description ?? null,
            icon: input.icon ?? null,
            is_active: input.isActive,
          })
          .returning('*');

        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'SPECIALIZATION_CREATED',
          entityType: 'specialization',
          entityId: (created as { id: string }).id,
          ipAddress,
          metadata: { name: input.name, slug },
        });

        const row = created as {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          icon: string | null;
          is_active: boolean;
          created_at: Date;
        };
        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          description: row.description,
          icon: row.icon,
          isActive: Boolean(row.is_active),
          doctorCount: 0,
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    } catch (err) {
      if ((err as PgError).code === '23505') {
        throw new ConflictError('A specialization with this name already exists', 'SPECIALIZATION_EXISTS');
      }
      throw err;
    }
  }

  async updateSpecialization(
    specializationId: string,
    adminUserId: string,
    input: AdminUpdateSpecializationInput,
    ipAddress: string | null,
  ): Promise<AdminSpecializationItem> {
    try {
      return await db.transaction(async (trx) => {
        const existing = await trx('specializations')
          .where({ id: specializationId })
          .forUpdate()
          .first<{ id: string; name: string }>();
        if (!existing) {
          throw new NotFoundError('Specialization not found');
        }

        const updates: Record<string, unknown> = {};
        if (input.name !== undefined) {
          updates.name = input.name;
          updates.slug = slugify(input.name);
        }
        if (input.description !== undefined) updates.description = input.description;
        if (input.icon !== undefined) updates.icon = input.icon;
        if (input.isActive !== undefined) updates.is_active = input.isActive;

        const [updated] =
          Object.keys(updates).length > 0
            ? await trx('specializations').where({ id: specializationId }).update(updates).returning('*')
            : [existing];

        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'SPECIALIZATION_UPDATED',
          entityType: 'specialization',
          entityId: specializationId,
          ipAddress,
          metadata: updates,
        });

        const countRow = await trx('doctor_specializations')
          .where({ specialization_id: specializationId })
          .count<{ total: string }>('doctor_id as total')
          .first();

        const row = updated as {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          icon: string | null;
          is_active: boolean;
          created_at: Date;
        };
        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          description: row.description,
          icon: row.icon,
          isActive: Boolean(row.is_active),
          doctorCount: Number(countRow?.total ?? 0),
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    } catch (err) {
      if ((err as PgError).code === '23505') {
        throw new ConflictError('A specialization with this name already exists', 'SPECIALIZATION_EXISTS');
      }
      throw err;
    }
  }

  async deleteSpecialization(
    specializationId: string,
    adminUserId: string,
    ipAddress: string | null,
  ): Promise<void> {
    try {
      await db.transaction(async (trx) => {
        const existing = await trx('specializations')
          .where({ id: specializationId })
          .forUpdate()
          .first<{ id: string }>('id');
        if (!existing) {
          throw new NotFoundError('Specialization not found');
        }

        const inUse = await trx('doctor_specializations')
          .where({ specialization_id: specializationId })
          .first<{ doctor_id: string }>('doctor_id');
        if (inUse) {
          throw new ConflictError(
            'This specialization is assigned to existing doctors; deactivate it instead.',
            'SPECIALIZATION_IN_USE',
          );
        }

        await trx('specializations').where({ id: specializationId }).delete();
        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'SPECIALIZATION_DELETED',
          entityType: 'specialization',
          entityId: specializationId,
          ipAddress,
        });
      });
    } catch (err) {
      if ((err as PgError).code === '23503') {
        throw new ConflictError(
          'This specialization is assigned to existing doctors; deactivate it instead.',
          'SPECIALIZATION_IN_USE',
        );
      }
      throw err;
    }
  }

  async listServices(q?: string) {
    return adminRepository.listServices(q);
  }

  async createService(
    adminUserId: string,
    input: AdminCreateServiceCatalogInput,
    ipAddress: string | null,
  ): Promise<AdminCatalogServiceItem> {
    try {
      return await db.transaction(async (trx) => {
        const [created] = await trx('services_catalog')
          .insert({
            name: input.name,
            description: input.description ?? null,
            is_active: input.isActive,
          })
          .returning('*');

        const row = created as {
          id: string;
          name: string;
          description: string | null;
          is_active: boolean;
          created_at: Date;
        };

        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'SERVICE_CATALOG_CREATED',
          entityType: 'service_catalog',
          entityId: row.id,
          ipAddress,
          metadata: { name: row.name },
        });

        return {
          id: row.id,
          name: row.name,
          description: row.description,
          isActive: Boolean(row.is_active),
          doctorCount: 0,
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    } catch (err) {
      if ((err as PgError).code === '23505') {
        throw new ConflictError('A catalog service with this name already exists', 'SERVICE_EXISTS');
      }
      throw err;
    }
  }

  async updateService(
    serviceId: string,
    adminUserId: string,
    input: AdminUpdateServiceCatalogInput,
    ipAddress: string | null,
  ): Promise<AdminCatalogServiceItem> {
    try {
      return await db.transaction(async (trx) => {
        const existing = await trx('services_catalog')
          .where({ id: serviceId })
          .forUpdate()
          .first();
        if (!existing) {
          throw new NotFoundError('Catalog service not found');
        }

        const updates: Record<string, unknown> = {};
        if (input.name !== undefined) updates.name = input.name;
        if (input.description !== undefined) updates.description = input.description;
        if (input.isActive !== undefined) updates.is_active = input.isActive;

        const [updated] =
          Object.keys(updates).length > 0
            ? await trx('services_catalog').where({ id: serviceId }).update(updates).returning('*')
            : [existing];

        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'SERVICE_CATALOG_UPDATED',
          entityType: 'service_catalog',
          entityId: serviceId,
          ipAddress,
          metadata: updates,
        });

        const countRow = await trx('doctor_services')
          .where({ catalog_service_id: serviceId })
          .count<{ total: string }>('id as total')
          .first();

        const row = updated as {
          id: string;
          name: string;
          description: string | null;
          is_active: boolean;
          created_at: Date;
        };

        return {
          id: row.id,
          name: row.name,
          description: row.description,
          isActive: Boolean(row.is_active),
          doctorCount: Number(countRow?.total ?? 0),
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    } catch (err) {
      if ((err as PgError).code === '23505') {
        throw new ConflictError('A catalog service with this name already exists', 'SERVICE_EXISTS');
      }
      throw err;
    }
  }

  async deleteService(
    serviceId: string,
    adminUserId: string,
    ipAddress: string | null,
  ): Promise<void> {
    await db.transaction(async (trx) => {
      const deleted = await trx('services_catalog').where({ id: serviceId }).delete();
      if (deleted === 0) {
        throw new NotFoundError('Catalog service not found');
      }
      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: 'SERVICE_CATALOG_DELETED',
        entityType: 'service_catalog',
        entityId: serviceId,
        ipAddress,
      });
    });
  }

  async listClinics(q?: string) {
    return adminRepository.listClinics(q);
  }

  async createClinic(
    adminUserId: string,
    input: AdminCreateClinicInput,
    ipAddress: string | null,
  ): Promise<AdminClinicItem> {
    try {
      return await db.transaction(async (trx) => {
        const [created] = await trx('clinics')
          .insert({
            name: input.name,
            address: input.address,
            city: input.city,
            state: input.state,
            postal_code: input.postalCode ?? null,
            phone: input.phone ?? null,
            is_active: input.isActive,
          })
          .returning('*');

        const row = created as {
          id: string;
          name: string;
          address: string;
          city: string;
          state: string;
          postal_code: string | null;
          phone: string | null;
          is_active: boolean;
          created_at: Date;
        };

        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'CLINIC_CREATED',
          entityType: 'clinic',
          entityId: row.id,
          ipAddress,
          metadata: { name: row.name, city: row.city },
        });

        return {
          id: row.id,
          name: row.name,
          address: row.address,
          city: row.city,
          state: row.state,
          postalCode: row.postal_code,
          phone: row.phone,
          isActive: Boolean(row.is_active),
          doctorCount: 0,
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    } catch (err) {
      if ((err as PgError).code === '23505') {
        throw new ConflictError('A clinic with this name in this city already exists', 'CLINIC_EXISTS');
      }
      throw err;
    }
  }

  async updateClinic(
    clinicId: string,
    adminUserId: string,
    input: AdminUpdateClinicInput,
    ipAddress: string | null,
  ): Promise<AdminClinicItem> {
    try {
      return await db.transaction(async (trx) => {
        const existing = await trx('clinics').where({ id: clinicId }).forUpdate().first();
        if (!existing) {
          throw new NotFoundError('Clinic not found');
        }

        const updates: Record<string, unknown> = {};
        if (input.name !== undefined) updates.name = input.name;
        if (input.address !== undefined) updates.address = input.address;
        if (input.city !== undefined) updates.city = input.city;
        if (input.state !== undefined) updates.state = input.state;
        if (input.postalCode !== undefined) updates.postal_code = input.postalCode;
        if (input.phone !== undefined) updates.phone = input.phone;
        if (input.isActive !== undefined) updates.is_active = input.isActive;

        const [updated] =
          Object.keys(updates).length > 0
            ? await trx('clinics').where({ id: clinicId }).update(updates).returning('*')
            : [existing];

        // Keep linked doctor clinic fields synchronized if clinic details updated
        const doctorSyncUpdates: Record<string, unknown> = {};
        if (input.name !== undefined) doctorSyncUpdates.clinic_name = input.name;
        if (input.address !== undefined) doctorSyncUpdates.clinic_address = input.address;
        if (input.city !== undefined) doctorSyncUpdates.city = input.city;
        if (input.state !== undefined) doctorSyncUpdates.state = input.state;
        if (input.postalCode !== undefined) doctorSyncUpdates.postal_code = input.postalCode;
        if (Object.keys(doctorSyncUpdates).length > 0) {
          await trx('doctors').where({ clinic_id: clinicId }).update(doctorSyncUpdates);
        }

        await recordAuditLogInTrx(trx, {
          actorUserId: adminUserId,
          action: 'CLINIC_UPDATED',
          entityType: 'clinic',
          entityId: clinicId,
          ipAddress,
          metadata: updates,
        });

        const countRow = await trx('doctors')
          .where({ clinic_id: clinicId })
          .count<{ total: string }>('id as total')
          .first();

        const row = updated as {
          id: string;
          name: string;
          address: string;
          city: string;
          state: string;
          postal_code: string | null;
          phone: string | null;
          is_active: boolean;
          created_at: Date;
        };

        return {
          id: row.id,
          name: row.name,
          address: row.address,
          city: row.city,
          state: row.state,
          postalCode: row.postal_code,
          phone: row.phone,
          isActive: Boolean(row.is_active),
          doctorCount: Number(countRow?.total ?? 0),
          createdAt: new Date(row.created_at).toISOString(),
        };
      });
    } catch (err) {
      if ((err as PgError).code === '23505') {
        throw new ConflictError('A clinic with this name in this city already exists', 'CLINIC_EXISTS');
      }
      throw err;
    }
  }

  async deleteClinic(
    clinicId: string,
    adminUserId: string,
    ipAddress: string | null,
  ): Promise<void> {
    await db.transaction(async (trx) => {
      const deleted = await trx('clinics').where({ id: clinicId }).delete();
      if (deleted === 0) {
        throw new NotFoundError('Clinic not found');
      }
      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: 'CLINIC_DELETED',
        entityType: 'clinic',
        entityId: clinicId,
        ipAddress,
      });
    });
  }

  async listAppointments(query: AdminAppointmentsQueryInput) {
    return adminRepository.listAppointments(query);
  }

  async cancelAppointment(
    appointmentId: string,
    adminUserId: string,
    input: AdminCancelAppointmentInput,
    ipAddress: string | null,
  ): Promise<CancelAppointmentOutcome> {
    const notificationIds: string[] = [];

    const outcome = await db.transaction(async (trx) => {
      const appointment = await trx('appointments')
        .where({ id: appointmentId })
        .forUpdate()
        .first<{
          id: string;
          booking_reference: string;
          patient_id: string;
          doctor_id: string;
          slot_id: string;
          appointment_date: Date | string;
          scheduled_start_utc: Date;
          scheduled_end_utc: Date;
          status: AppointmentStatus;
        }>();

      if (!appointment) {
        throw new NotFoundError('Appointment not found');
      }

      if (
        appointment.status === 'COMPLETED' ||
        appointment.status === 'NO_SHOW' ||
        appointment.status === 'EXPIRED' ||
        appointment.status === 'CANCELLED_BY_PATIENT' ||
        appointment.status === 'CANCELLED_BY_DOCTOR'
      ) {
        throw new BadRequestError(
          `Cannot cancel an appointment in ${appointment.status} status`,
          'CANNOT_CANCEL',
        );
      }

      const now = new Date();
      const capturedPayment = await trx('payments')
        .select('id', 'amount_paise')
        .where({ appointment_id: appointment.id })
        .whereIn('status', ['CAPTURED', 'PARTIALLY_REFUNDED'])
        .forUpdate()
        .first<{ id: string; amount_paise: number }>();

      let refundableBalance = 0;
      if (capturedPayment && input.initiateRefund) {
        const existingRefundRows = await trx('refunds')
          .where({ payment_id: capturedPayment.id })
          .whereIn('status', ['INITIATED', 'PROCESSED'])
          .select<{ amount_paise: number }[]>('amount_paise');
        const alreadyAllocated = existingRefundRows.reduce(
          (sum, row) => sum + Number(row.amount_paise),
          0,
        );
        refundableBalance = Math.max(0, Number(capturedPayment.amount_paise) - alreadyAllocated);
      }

      const policy = evaluateDoctorCancellationPolicy(
        refundableBalance,
        new Date(appointment.scheduled_start_utc),
        now,
      );

      await trx('appointments')
        .where({ id: appointment.id })
        .update({
          status: 'CANCELLED_BY_DOCTOR',
          cancellation_reason: input.reason,
          cancelled_by: adminUserId,
          cancelled_at: trx.fn.now(),
        });

      const slotReleased = new Date(appointment.scheduled_end_utc).getTime() > now.getTime();
      if (slotReleased) {
        await trx('appointment_slots')
          .where({ id: appointment.slot_id })
          .update({
            status: 'AVAILABLE',
            held_until: null,
            held_by_patient_id: null,
            version: trx.raw('version + 1'),
          });
      }

      let createdRefundId: string | null = null;
      if (capturedPayment && input.initiateRefund && policy.refundAmountPaise > 0) {
        await trx('payments')
          .where({ id: capturedPayment.id })
          .update({ status: 'REFUND_PENDING' });

        const [inserted] = await trx('refunds')
          .insert({
            payment_id: capturedPayment.id,
            appointment_id: appointment.id,
            amount_paise: policy.refundAmountPaise,
            status: 'INITIATED',
            reason: `Cancelled by admin: ${input.reason}`,
            initiated_by: adminUserId,
          })
          .returning('id');
        createdRefundId = (inserted as { id: string }).id;
      }

      await trx('appointment_status_history').insert({
        appointment_id: appointment.id,
        from_status: appointment.status,
        to_status: 'CANCELLED_BY_DOCTOR',
        changed_by: adminUserId,
        reason: input.reason,
        metadata: JSON.stringify({
          cancelledByRole: 'ADMIN',
          refundId: createdRefundId,
          refundTier: policy.tierLabel,
          refundPercentage: policy.refundPercentage,
          refundAmountPaise: policy.refundAmountPaise,
          slotReleased,
        }),
      });

      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: 'ADMIN_APPOINTMENT_CANCELLED',
        entityType: 'appointment',
        entityId: appointment.id,
        ipAddress,
        metadata: {
          bookingReference: appointment.booking_reference,
          refundId: createdRefundId,
          refundAmountPaise: policy.refundAmountPaise,
          reason: input.reason,
        },
      });

      const patientUser = await trx('patients as pat')
        .join('users as u', 'pat.user_id', 'u.id')
        .where({ 'pat.id': appointment.patient_id })
        .first<{ user_id: string; email: string }>('u.id as user_id', 'u.email');

      if (patientUser) {
        const created = await notificationsRepository.insertInAppAndEmail(
          {
            userId: patientUser.user_id,
            email: patientUser.email,
            appointmentId: appointment.id,
            eventType: 'APPOINTMENT_CANCELLED',
            subject: `Appointment ${appointment.booking_reference} Cancelled by Admin`,
            body:
              policy.refundAmountPaise > 0
                ? `Your appointment (${appointment.booking_reference}) was cancelled (${input.reason}). A full refund of INR ${(policy.refundAmountPaise / 100).toFixed(2)} has been initiated.`
                : `Your appointment (${appointment.booking_reference}) was cancelled (${input.reason}).`,
            payload: {
              bookingReference: appointment.booking_reference,
              cancelledBy: 'ADMIN',
              refundAmountPaise: policy.refundAmountPaise,
            },
          },
          trx,
        );
        notificationIds.push(...created);
      }

      return {
        appointmentId: appointment.id,
        status: 'CANCELLED_BY_DOCTOR' as const,
        refundTier: policy.tierLabel,
        refundAmountPaise: policy.refundAmountPaise,
        createdRefundId,
        doctorId: appointment.doctor_id,
        appointmentDate: String(appointment.appointment_date).slice(0, 10),
      };
    });

    let finalRefundStatus: RefundStatus | null = outcome.createdRefundId ? 'INITIATED' : null;
    let razorpayRefundId: string | null = null;
    if (outcome.createdRefundId) {
      try {
        const executed = await paymentsService.executeRefundRow(outcome.createdRefundId);
        finalRefundStatus = executed.status;
        razorpayRefundId = executed.razorpayRefundId;
      } catch (err) {
        logger.warn(
          { err, refundId: outcome.createdRefundId, appointmentId },
          'Automatic Razorpay refund execution deferred after admin cancellation',
        );
      }
    }

    await Promise.allSettled(notificationIds.map((id) => dispatchNotificationJob(id)));
    emitQueueUpdated(outcome.doctorId, outcome.appointmentDate);
    await notificationsService.notifyDoctorAppointmentCancelled(appointmentId, input.reason);

    return {
      appointmentId: outcome.appointmentId,
      status: outcome.status,
      refundTier: outcome.refundTier,
      refundAmountPaise: outcome.refundAmountPaise,
      refundId: outcome.createdRefundId,
      refundStatus: finalRefundStatus,
      razorpayRefundId,
    };
  }

  async listPayments(query: AdminPaymentsQueryInput) {
    return adminRepository.listPayments(query);
  }

  async initiatePaymentRefund(
    paymentId: string,
    adminUserId: string,
    input: InitiateRefundInput,
    ipAddress: string | null,
  ) {
    const refund = await paymentsService.initiateRefund({
      paymentId,
      amountPaise: input.amountPaise,
      reason: input.reason,
      initiatedByUserId: adminUserId,
    });

    await db.transaction(async (trx) => {
      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: 'ADMIN_REFUND_INITIATED',
        entityType: 'refund',
        entityId: refund.id,
        ipAddress,
        metadata: {
          paymentId,
          amountPaise: refund.amountPaise,
          status: refund.status,
          razorpayRefundId: refund.razorpayRefundId,
          reason: input.reason,
        },
      });
    });

    return refund;
  }

  async listRefunds(query: AdminRefundsQueryInput) {
    return adminRepository.listRefunds(query);
  }

  async listIssues(query: AdminIssuesQueryInput) {
    return adminRepository.listIssues(query);
  }

  async updateIssue(
    issueId: string,
    adminUserId: string,
    input: AdminUpdateIssueInput,
    ipAddress: string | null,
  ) {
    return db.transaction(async (trx) => {
      const existing = await trx('reported_issues').where({ id: issueId }).forUpdate().first();
      if (!existing) {
        throw new NotFoundError('Reported issue not found');
      }

      const isResolved = input.status === 'RESOLVED' || input.status === 'CLOSED';
      const [updated] = await trx('reported_issues')
        .where({ id: issueId })
        .update({
          status: input.status,
          resolution_notes:
            input.resolutionNotes !== undefined
              ? input.resolutionNotes
              : (existing as { resolution_notes: string | null }).resolution_notes,
          resolved_by: isResolved ? adminUserId : null,
          resolved_at: isResolved ? trx.fn.now() : null,
        })
        .returning('*');

      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: `ISSUE_${input.status}`,
        entityType: 'reported_issue',
        entityId: issueId,
        ipAddress,
        metadata: {
          status: input.status,
          resolutionNotes: input.resolutionNotes ?? null,
        },
      });

      return updated;
    });
  }

  async listAuditLogs(filters?: { entityType?: string; action?: string; limit?: number }) {
    return adminRepository.listAuditLogs(filters);
  }

  async getContactSettings(): Promise<PublicContactSettings> {
    return adminRepository.getContactSettings();
  }

  async updateContactSettings(
    adminUserId: string,
    input: AdminUpdateContactSettingsInput,
    ipAddress: string | null,
  ): Promise<PublicContactSettings> {
    const nextValue: PublicContactSettings = {
      phone: input.phone ?? null,
      whatsapp: input.whatsapp ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
    };

    await db.transaction(async (trx) => {
      await trx('platform_settings')
        .insert({
          key: 'contact_info',
          value: JSON.stringify(nextValue),
          updated_by: adminUserId,
        })
        .onConflict('key')
        .merge({
          value: JSON.stringify(nextValue),
          updated_by: adminUserId,
          updated_at: trx.fn.now(),
        });

      await recordAuditLogInTrx(trx, {
        actorUserId: adminUserId,
        action: 'ADMIN_CONTACT_SETTINGS_UPDATED',
        entityType: 'platform_settings',
        entityId: null,
        ipAddress,
        metadata: {
          hasPhone: Boolean(nextValue.phone),
          hasWhatsapp: Boolean(nextValue.whatsapp),
          hasEmail: Boolean(nextValue.email),
          hasAddress: Boolean(nextValue.address),
        },
      });
    });

    return nextValue;
  }
}

export const adminService = new AdminService();
