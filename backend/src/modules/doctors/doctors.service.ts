import type {
  AppointmentAuditDetail,
  AppointmentStatus,
  AvailableRescheduleSession,
  CancelAppointmentOutcome,
  CreateDoctorServiceInput,
  DoctorAppointmentItem,
  DoctorAppointmentsQueryInput,
  DoctorCancelAppointmentInput,
  DoctorCatalogData,
  DoctorDashboardOverview,
  DoctorFullProfile,
  DoctorQualificationInput,
  DoctorQualificationItem,
  DoctorRescheduleAppointmentInput,
  DoctorServiceItem,
  DoctorSpecializationItem,
  DoctorSpecializationsSyncInput,
  PaginatedResponse,
  PublicDoctorDetail,
  PublicDoctorSummary,
  PublicDoctorsQueryInput,
  RefundStatus,
  SlotStatus,
  SpecializationItem,
  UpdateDoctorProfileSetupInput,
  UpdateDoctorServiceInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { logger } from '../../config/logger';
import { emitQueueUpdated } from '../../realtime/socket';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { evaluateDoctorCancellationPolicy } from '../../utils/policy';
import { allocateSessionSlotInTrx } from '../appointments/session-allocator';
import { notificationsService } from '../notifications/notifications.service';
import { paymentsService } from '../payments/payments.service';
import { assignNextQueueNumberInTrx } from '../queue/queue.service';
import { doctorsRepository, type DoctorRecord } from './doctors.repository';

export class DoctorsService {
  private async requireDoctorByUserId(userId: string): Promise<DoctorRecord> {
    const doctor = await doctorsRepository.findByUserId(userId);
    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }
    return doctor;
  }

  async getDashboardOverview(userId: string): Promise<DoctorDashboardOverview> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.getDashboardOverview(doctor);
  }

  async getFullProfile(userId: string): Promise<DoctorFullProfile> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.getFullProfileByDoctorRecord(doctor);
  }

  async updateCoreProfile(
    userId: string,
    input: UpdateDoctorProfileSetupInput,
  ): Promise<DoctorFullProfile> {
    const updated = await doctorsRepository.updateByUserId(userId, input);
    return doctorsRepository.getFullProfileByDoctorRecord(updated);
  }

  async getCatalog(): Promise<DoctorCatalogData> {
    return doctorsRepository.getCatalogData();
  }

  async listPublicSpecializations(
    options: { hasDoctors?: boolean } = {},
  ): Promise<SpecializationItem[]> {
    return doctorsRepository.listPublicSpecializations(options);
  }

  async syncSpecializations(
    userId: string,
    input: DoctorSpecializationsSyncInput,
  ): Promise<DoctorSpecializationItem[]> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.syncSpecializations(
      doctor.id,
      input.primarySpecializationId,
      input.secondarySpecializationIds,
    );
  }

  async addQualification(
    userId: string,
    input: DoctorQualificationInput,
  ): Promise<DoctorQualificationItem> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.addQualification(doctor.id, input);
  }

  async deleteQualification(userId: string, qualificationId: string): Promise<void> {
    const doctor = await this.requireDoctorByUserId(userId);
    const removed = await doctorsRepository.deleteQualification(doctor.id, qualificationId);
    if (!removed) {
      throw new NotFoundError('Qualification entry not found');
    }
  }

  async createService(
    userId: string,
    input: CreateDoctorServiceInput,
  ): Promise<DoctorServiceItem> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.createService(doctor.id, input);
  }

  async updateService(
    userId: string,
    serviceId: string,
    input: UpdateDoctorServiceInput,
  ): Promise<DoctorServiceItem> {
    const doctor = await this.requireDoctorByUserId(userId);
    const updated = await doctorsRepository.updateService(doctor.id, serviceId, input);
    if (!updated) {
      throw new NotFoundError('Doctor service not found');
    }
    return updated;
  }

  async deleteService(userId: string, serviceId: string): Promise<void> {
    const doctor = await this.requireDoctorByUserId(userId);
    const removed = await doctorsRepository.deleteService(doctor.id, serviceId);
    if (!removed) {
      throw new NotFoundError('Doctor service not found');
    }
  }

  async listAppointments(
    userId: string,
    query: DoctorAppointmentsQueryInput,
  ): Promise<PaginatedResponse<DoctorAppointmentItem>> {
    const doctor = await this.requireDoctorByUserId(userId);
    return doctorsRepository.listDoctorAppointments(doctor.id, doctor.timezone, query);
  }

  async getAppointmentAudit(userId: string, appointmentId: string): Promise<AppointmentAuditDetail> {
    const doctor = await this.requireDoctorByUserId(userId);
    const detail = await doctorsRepository.getAppointmentAuditDetail(doctor.id, appointmentId);
    if (!detail) {
      throw new NotFoundError('Appointment not found');
    }
    return detail;
  }

  async getRescheduleSessions(
    userId: string,
    appointmentId: string,
  ): Promise<AvailableRescheduleSession[]> {
    const doctor = await this.requireDoctorByUserId(userId);
    const appointment = await doctorsRepository.findDoctorAppointmentById(doctor.id, appointmentId);
    if (!appointment) {
      throw new NotFoundError('Appointment not found');
    }
    if (appointment.status !== 'CONFIRMED' && appointment.status !== 'PENDING_PAYMENT') {
      throw new BadRequestError(
        'Only confirmed or pending-payment appointments can be rescheduled',
        'INVALID_APPOINTMENT_STATE',
      );
    }
    return doctorsRepository.listAvailableRescheduleSessions(doctor.id, doctor.timezone);
  }

  async cancelAppointment(
    userId: string,
    appointmentId: string,
    input: DoctorCancelAppointmentInput,
  ): Promise<CancelAppointmentOutcome> {
    const doctor = await this.requireDoctorByUserId(userId);

    const outcome = await db.transaction(async (trx) => {
      const appointment = await trx('appointments')
        .where({ id: appointmentId, doctor_id: doctor.id })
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
        appointment.status !== 'PENDING_PAYMENT' &&
        appointment.status !== 'CONFIRMED' &&
        appointment.status !== 'ARRIVED'
      ) {
        throw new BadRequestError(
          `Cannot cancel an appointment in ${appointment.status} status`,
          'CANNOT_CANCEL',
        );
      }

      const now = new Date();
      if (new Date(appointment.scheduled_end_utc).getTime() <= now.getTime()) {
        throw new BadRequestError('Cannot cancel a past or ended appointment', 'PAST_APPOINTMENT');
      }

      const capturedPayment = await trx('payments')
        .select('id', 'amount_paise')
        .where({ appointment_id: appointment.id })
        .whereIn('status', ['CAPTURED', 'PARTIALLY_REFUNDED'])
        .forUpdate()
        .first<{ id: string; amount_paise: number }>();

      let refundableBalance = 0;
      if (capturedPayment) {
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
          cancelled_by: userId,
          cancelled_at: trx.fn.now(),
        });

      const slotReleased =
        policy.releaseSlot && new Date(appointment.scheduled_end_utc).getTime() > now.getTime();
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
      if (capturedPayment && policy.refundAmountPaise > 0) {
        await trx('payments')
          .where({ id: capturedPayment.id })
          .update({ status: 'REFUND_PENDING' });

        const insertedRefunds = await trx('refunds')
          .insert({
            payment_id: capturedPayment.id,
            appointment_id: appointment.id,
            amount_paise: policy.refundAmountPaise,
            status: 'INITIATED',
            reason: `Cancelled by doctor: ${input.reason}`,
            initiated_by: userId,
          })
          .returning('id');
        const firstInserted = Array.isArray(insertedRefunds) ? insertedRefunds[0] : undefined;
        createdRefundId =
          typeof firstInserted === 'object' && firstInserted !== null && 'id' in firstInserted
            ? String((firstInserted as { id: string }).id)
            : null;
      }

      await trx('appointment_status_history').insert({
        appointment_id: appointment.id,
        from_status: appointment.status,
        to_status: 'CANCELLED_BY_DOCTOR',
        changed_by: userId,
        reason: input.reason,
        metadata: JSON.stringify({
          cancelledByRole: 'DOCTOR',
          refundId: createdRefundId,
          refundTier: policy.tierLabel,
          refundPercentage: policy.refundPercentage,
          refundAmountPaise: policy.refundAmountPaise,
          slotReleased,
        }),
      });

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
          'Automatic Razorpay refund execution deferred after doctor cancellation',
        );
      }
    }

    emitQueueUpdated(outcome.doctorId, outcome.appointmentDate);
    await notificationsService.notifyPatientDoctorCancelled(
      appointmentId,
      input.reason,
      outcome.refundAmountPaise,
    );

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

  async rescheduleAppointment(
    userId: string,
    appointmentId: string,
    input: DoctorRescheduleAppointmentInput,
  ): Promise<DoctorAppointmentItem> {
    const doctor = await this.requireDoctorByUserId(userId);

    const outcome = await db.transaction(async (trx) => {
      const appointment = await trx('appointments')
        .where({ id: appointmentId, doctor_id: doctor.id })
        .forUpdate()
        .first<{
          id: string;
          patient_id: string;
          doctor_id: string;
          slot_id: string;
          appointment_date: Date | string;
          scheduled_start_utc: Date;
          scheduled_end_utc: Date;
          status: AppointmentStatus;
          queue_number: number | null;
        }>();

      if (!appointment) {
        throw new NotFoundError('Appointment not found');
      }

      if (appointment.status !== 'CONFIRMED' && appointment.status !== 'PENDING_PAYMENT') {
        throw new BadRequestError(
          `Cannot reschedule an appointment in ${appointment.status} status`,
          'CANNOT_RESCHEDULE',
        );
      }

      if (new Date(appointment.scheduled_end_utc).getTime() <= Date.now()) {
        throw new BadRequestError('Cannot reschedule a past or ended appointment', 'PAST_APPOINTMENT');
      }

      const oldApptDateStr = String(appointment.appointment_date).slice(0, 10);
      let newSlotIdToUse: string;
      let newSlotDateStr: string;
      let scheduledStartUtc: Date;
      let scheduledEndUtc: Date;

      if (input.newAvailabilityId && input.newDate) {
        const oldSlot = await trx('appointment_slots')
          .where({ id: appointment.slot_id })
          .forUpdate()
          .first<{ id: string }>();

        const allocated = await allocateSessionSlotInTrx(trx, {
          doctorId: doctor.id,
          availabilityId: input.newAvailabilityId,
          appointmentDate: input.newDate,
        });

        if (
          input.newDate === oldApptDateStr &&
          allocated.sessionStartUtc.getTime() === new Date(appointment.scheduled_start_utc).getTime()
        ) {
          throw new BadRequestError(
            'Please choose a different clinic session or date to reschedule',
            'SAME_SESSION',
          );
        }

        if (oldSlot) {
          await trx('appointment_slots')
            .where({ id: oldSlot.id })
            .update({
              status: 'AVAILABLE',
              held_until: null,
              held_by_patient_id: null,
              version: trx.raw('version + 1'),
            });
        }

        newSlotIdToUse = allocated.slot.id;
        newSlotDateStr = input.newDate;
        scheduledStartUtc = allocated.sessionStartUtc;
        scheduledEndUtc = allocated.sessionEndUtc;
      } else {
        if (!input.newSlotId) {
          throw new BadRequestError('Please select a new session or slot', 'INVALID_RESCHEDULE');
        }
        if (appointment.slot_id === input.newSlotId) {
          throw new BadRequestError('Please choose a different slot to reschedule', 'SAME_SLOT');
        }

        const slotIdsToLock = [appointment.slot_id, input.newSlotId].sort();
        const lockedSlots = await trx('appointment_slots')
          .whereIn('id', slotIdsToLock)
          .orderBy('id', 'asc')
          .forUpdate()
          .select<{
            id: string;
            doctor_id: string;
            slot_date: Date | string;
            start_time_utc: Date;
            end_time_utc: Date;
            status: SlotStatus;
          }[]>();

        const oldSlot = lockedSlots.find((s) => s.id === appointment.slot_id);
        const newSlot = lockedSlots.find((s) => s.id === input.newSlotId);

        if (!newSlot) {
          throw new NotFoundError('Selected target slot does not exist');
        }
        if (newSlot.doctor_id !== doctor.id) {
          throw new BadRequestError(
            'Cannot reschedule to a slot belonging to another doctor',
            'DOCTOR_MISMATCH',
          );
        }
        if (newSlot.status !== 'AVAILABLE') {
          throw new ConflictError('Selected slot is no longer available', 'SLOT_UNAVAILABLE');
        }
        if (new Date(newSlot.start_time_utc).getTime() <= Date.now()) {
          throw new BadRequestError('Cannot reschedule to a past time slot', 'PAST_SLOT');
        }

        if (oldSlot) {
          await trx('appointment_slots')
            .where({ id: oldSlot.id })
            .update({
              status: 'AVAILABLE',
              held_until: null,
              held_by_patient_id: null,
              version: trx.raw('version + 1'),
            });
        }

        newSlotIdToUse = newSlot.id;
        newSlotDateStr = String(newSlot.slot_date).slice(0, 10);
        scheduledStartUtc = newSlot.start_time_utc;
        scheduledEndUtc = newSlot.end_time_utc;
      }

      const targetSlotStatus: SlotStatus =
        appointment.status === 'CONFIRMED' ? 'BOOKED' : 'HELD';

      await trx('appointment_slots')
        .where({ id: newSlotIdToUse })
        .update({
          status: targetSlotStatus,
          held_until: targetSlotStatus === 'HELD' ? trx.raw(`NOW() + INTERVAL '10 minutes'`) : null,
          held_by_patient_id: targetSlotStatus === 'HELD' ? appointment.patient_id : null,
          version: trx.raw('version + 1'),
        });

      let nextQueueNumber: number | null = appointment.queue_number;
      if (
        appointment.status === 'CONFIRMED' &&
        (newSlotDateStr !== oldApptDateStr || nextQueueNumber === null)
      ) {
        nextQueueNumber = await assignNextQueueNumberInTrx(trx, doctor.id, newSlotDateStr);
      }

      await trx('appointments')
        .where({ id: appointment.id })
        .update({
          slot_id: newSlotIdToUse,
          appointment_date: newSlotDateStr,
          scheduled_start_utc: scheduledStartUtc,
          scheduled_end_utc: scheduledEndUtc,
          queue_number: nextQueueNumber,
        });

      await trx('appointment_status_history').insert({
        appointment_id: appointment.id,
        from_status: appointment.status,
        to_status: appointment.status,
        changed_by: userId,
        reason: input.reason ?? 'Rescheduled by doctor',
        metadata: JSON.stringify({
          action: 'DOCTOR_RESCHEDULED_SESSION',
          rescheduledByRole: 'DOCTOR',
          previousSlotId: appointment.slot_id,
          newSlotId: newSlotIdToUse,
          previousStartUtc: appointment.scheduled_start_utc,
          newStartUtc: scheduledStartUtc,
          newQueueNumber: nextQueueNumber,
        }),
      });

      return {
        doctorId: doctor.id,
        oldDateStr: oldApptDateStr,
        newDateStr: newSlotDateStr,
        previousStartUtc: new Date(appointment.scheduled_start_utc),
        newStartUtc: new Date(scheduledStartUtc),
        newQueueNumber: nextQueueNumber,
      };
    });

    emitQueueUpdated(outcome.doctorId, outcome.oldDateStr);
    if (outcome.newDateStr !== outcome.oldDateStr) {
      emitQueueUpdated(outcome.doctorId, outcome.newDateStr);
    }

    await notificationsService.notifyPatientDoctorRescheduled(
      appointmentId,
      outcome.previousStartUtc,
      outcome.newStartUtc,
      input.reason,
      outcome.newQueueNumber,
    );

    const updated = await doctorsRepository.findDoctorAppointmentById(doctor.id, appointmentId);
    if (!updated) {
      throw new NotFoundError('Appointment not found');
    }
    return updated;
  }

  async listPublicLocations(): Promise<Array<{ city: string; state: string }>> {
    return doctorsRepository.listPublicLocations();
  }

  async listPublicDoctors(
    query: PublicDoctorsQueryInput,
  ): Promise<PaginatedResponse<PublicDoctorSummary>> {
    return doctorsRepository.listPublicDoctors(query);
  }

  async getPublicDoctorBySlug(slug: string): Promise<PublicDoctorDetail> {
    const doctor = await doctorsRepository.getPublicDoctorBySlug(slug);
    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }
    return doctor;
  }
}

export const doctorsService = new DoctorsService();
