import type { Knex } from 'knex';
import {
  BOOKING_HOLD_TTL_MINUTES,
  type BookingDetailResponse,
  type BookingReservationResponse,
  type ReserveBookingInput,
  type SlotStatus,
} from '@hms/shared';
import { db } from '../../config/db';
import { generateBookingReference } from '../../utils/booking';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { patientsRepository } from '../patients/patients.repository';
import { appointmentsRepository } from './appointments.repository';
import { dispatchBookingExpiryJob } from './booking-expiry.queue';
import { allocateSessionSlotInTrx } from './session-allocator';

interface LockedSlotRow {
  id: string;
  doctor_id: string;
  slot_date: string;
  start_time_utc: Date;
  end_time_utc: Date;
  status: SlotStatus;
  held_until: Date | null;
  held_by_patient_id: string | null;
}

interface DoctorBookingCheckRow {
  id: string;
  approval_status: string;
  is_accepting_bookings: boolean;
  consultation_fee_paise: number;
  consultation_duration_mins: number;
  user_is_active: boolean;
}

interface PgUniqueError extends Error {
  code?: string;
}

export class AppointmentsService {
  private async requirePatient(userId: string) {
    const patient = await patientsRepository.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }
    return patient;
  }

  private async expireSlotHoldIfStale(slot: LockedSlotRow, trx: Knex.Transaction): Promise<boolean> {
    if (slot.status !== 'HELD' || !slot.held_until) {
      return false;
    }
    if (new Date(slot.held_until).getTime() > Date.now()) {
      return false;
    }

    const holdingAppt = await trx('appointments')
      .where({ slot_id: slot.id, status: 'PENDING_PAYMENT' })
      .forUpdate()
      .first<{ id: string; status: string }>();

    if (holdingAppt) {
      const protectedPayment = await trx('payments')
        .where({ appointment_id: holdingAppt.id })
        .whereIn('status', ['AUTHORIZED', 'CAPTURED'])
        .first();

      if (protectedPayment) {
        // Do not release a slot whose payment was already authorized or captured
        return false;
      }

      await trx('appointments').where({ id: holdingAppt.id }).update({ status: 'EXPIRED' });
      await trx('appointment_status_history').insert({
        appointment_id: holdingAppt.id,
        from_status: 'PENDING_PAYMENT',
        to_status: 'EXPIRED',
        reason: 'Reservation hold expired',
      });
    }

    await trx('appointment_slots')
      .where({ id: slot.id })
      .update({
        status: 'AVAILABLE',
        held_until: null,
        held_by_patient_id: null,
        version: trx.raw('version + 1'),
      });

    slot.status = 'AVAILABLE';
    slot.held_until = null;
    slot.held_by_patient_id = null;
    return true;
  }

  async reserveAppointment(
    userId: string,
    input: ReserveBookingInput,
  ): Promise<BookingReservationResponse> {
    const patient = await this.requirePatient(userId);

    const createdResult = await db.transaction(async (trx) => {
      let slot: LockedSlotRow;
      let doctor: DoctorBookingCheckRow;
      let scheduledStartUtc: Date;
      let scheduledEndUtc: Date;

      if (input.availabilityId && input.doctorId && input.appointmentDate) {
        const allocated = await allocateSessionSlotInTrx(trx, {
          doctorId: input.doctorId,
          availabilityId: input.availabilityId,
          appointmentDate: input.appointmentDate,
        });
        slot = allocated.slot;
        doctor = allocated.doctor;
        scheduledStartUtc = allocated.sessionStartUtc;
        scheduledEndUtc = allocated.sessionEndUtc;
      } else {
        if (!input.slotId) {
          throw new BadRequestError('Please select a clinic session or slot', 'INVALID_BOOKING_TARGET');
        }
        // Lock the target slot row FOR UPDATE to serialize concurrent slot booking requests
        const foundSlot = await trx<LockedSlotRow>('appointment_slots')
          .where({ id: input.slotId })
          .forUpdate()
          .first();

        if (!foundSlot) {
          throw new NotFoundError('Appointment slot not found');
        }
        slot = foundSlot;

        const foundDoctor = await trx('doctors as d')
          .join('users as u', 'd.user_id', 'u.id')
          .where({ 'd.id': slot.doctor_id })
          .select<DoctorBookingCheckRow>(
            'd.id',
            'd.approval_status',
            'd.is_accepting_bookings',
            'd.consultation_fee_paise',
            'd.consultation_duration_mins',
            'u.is_active as user_is_active',
          )
          .first();

        if (!foundDoctor || foundDoctor.approval_status !== 'APPROVED' || !foundDoctor.user_is_active) {
          throw new BadRequestError('Doctor is not available for booking', 'DOCTOR_UNAVAILABLE');
        }
        doctor = foundDoctor;

        if (!doctor.is_accepting_bookings) {
          throw new BadRequestError(
            'Doctor is currently not accepting new bookings',
            'BOOKINGS_PAUSED',
          );
        }

        if (new Date(slot.start_time_utc).getTime() <= Date.now()) {
          throw new BadRequestError('Cannot book a time slot in the past', 'PAST_SLOT');
        }

        const slotDateStr = String(slot.slot_date).slice(0, 10);
        const blockedRule = await trx('doctor_availability')
          .where({ doctor_id: slot.doctor_id, specific_date: slotDateStr, is_active: true })
          .whereIn('schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
          .first();

        if (blockedRule) {
          throw new ConflictError(
            'This date is blocked or marked as a holiday by the doctor',
            'DATE_BLOCKED',
          );
        }

        await this.expireSlotHoldIfStale(slot, trx);

        if (slot.status !== 'AVAILABLE') {
          throw new ConflictError(
            'This appointment slot is no longer available. Please choose another slot.',
            'SLOT_UNAVAILABLE',
          );
        }

        scheduledStartUtc = slot.start_time_utc;
        scheduledEndUtc = slot.end_time_utc;
      }

      const slotDateStr = String(slot.slot_date).slice(0, 10);

      // 5. Server-side fee & duration resolution (never trust frontend amounts)
      let consultationFeePaise = doctor.consultation_fee_paise;
      let estimatedDurationMins = doctor.consultation_duration_mins;

      if (input.serviceId) {
        const svc = await trx('doctor_services')
          .where({ id: input.serviceId, doctor_id: slot.doctor_id, is_active: true })
          .select<{ id: string; fee_paise: number | null; duration_mins: number | null }>(
            'id',
            'fee_paise',
            'duration_mins',
          )
          .first();
        if (!svc) {
          throw new BadRequestError('Selected service is unavailable for this doctor', 'INVALID_SERVICE');
        }
        if (svc.fee_paise !== null) consultationFeePaise = svc.fee_paise;
        if (svc.duration_mins !== null) estimatedDurationMins = svc.duration_mins;
      }

      const holdMs = BOOKING_HOLD_TTL_MINUTES * 60 * 1000;
      const reservationExpiresAt = new Date(Date.now() + holdMs);
      const bookingReference = generateBookingReference(slotDateStr);

      // 6. Place HELD lock on slot and insert PENDING_PAYMENT appointment (protected by uq_appointments_active_slot)
      await trx('appointment_slots')
        .where({ id: slot.id })
        .update({
          status: 'HELD',
          held_until: reservationExpiresAt,
          held_by_patient_id: patient.id,
          version: trx.raw('version + 1'),
        });

      let insertedAppointmentId: string;
      try {
        const [inserted] = await trx('appointments')
          .insert({
            booking_reference: bookingReference,
            patient_id: patient.id,
            doctor_id: slot.doctor_id,
            slot_id: slot.id,
            service_id: input.serviceId ?? null,
            appointment_date: slotDateStr,
            scheduled_start_utc: scheduledStartUtc,
            scheduled_end_utc: scheduledEndUtc,
            status: 'PENDING_PAYMENT',
            estimated_duration_mins: estimatedDurationMins,
            consultation_fee_paise: consultationFeePaise,
            reason_for_visit: input.reasonForVisit ?? null,
            reservation_expires_at: reservationExpiresAt,
          })
          .returning('id');
        insertedAppointmentId = (inserted as { id: string }).id;
      } catch (err) {
        const pgErr = err as PgUniqueError;
        if (pgErr.code === '23505') {
          throw new ConflictError(
            'This appointment slot is no longer available. Please choose another slot.',
            'SLOT_UNAVAILABLE',
          );
        }
        throw err;
      }

      await trx('appointment_status_history').insert({
        appointment_id: insertedAppointmentId,
        from_status: null,
        to_status: 'PENDING_PAYMENT',
        changed_by: userId,
        reason: 'Temporary slot reservation created pending payment',
        metadata: JSON.stringify({
          slotId: slot.id,
          reservationExpiresAt: reservationExpiresAt.toISOString(),
        }),
      });

      const detail = await appointmentsRepository.findBookingDetailForPatient(
        patient.id,
        insertedAppointmentId,
        trx,
      );
      if (!detail) {
        throw new Error('Failed to load created reservation');
      }

      return { detail, holdMs };
    });

    await dispatchBookingExpiryJob(createdResult.detail.id, createdResult.holdMs);
    return createdResult.detail;
  }

  async getBookingDetail(userId: string, appointmentId: string): Promise<BookingDetailResponse> {
    const patient = await this.requirePatient(userId);

    await db.transaction(async (trx) => {
      const appt = await trx('appointments')
        .where({ id: appointmentId, patient_id: patient.id })
        .forUpdate()
        .first<{
          id: string;
          slot_id: string;
          status: string;
          reservation_expires_at: Date | null;
        }>();

      if (!appt) {
        throw new NotFoundError('Appointment booking not found');
      }

      if (
        appt.status === 'PENDING_PAYMENT' &&
        appt.reservation_expires_at &&
        new Date(appt.reservation_expires_at).getTime() <= Date.now()
      ) {
        const protectedPayment = await trx('payments')
          .where({ appointment_id: appt.id })
          .whereIn('status', ['AUTHORIZED', 'CAPTURED'])
          .first();

        if (!protectedPayment) {
          await trx('appointments').where({ id: appt.id }).update({ status: 'EXPIRED' });
          await trx('appointment_status_history').insert({
            appointment_id: appt.id,
            from_status: 'PENDING_PAYMENT',
            to_status: 'EXPIRED',
            reason: 'Reservation hold expired before payment completion',
          });
          await trx('appointment_slots')
            .where({ id: appt.slot_id, status: 'HELD' })
            .update({
              status: 'AVAILABLE',
              held_until: null,
              held_by_patient_id: null,
              version: trx.raw('version + 1'),
            });
        }
      }
    });

    const detail = await appointmentsRepository.findBookingDetailForPatient(patient.id, appointmentId);
    if (!detail) {
      throw new NotFoundError('Appointment booking not found');
    }
    return detail;
  }

  async releaseReservation(userId: string, appointmentId: string): Promise<{ released: true }> {
    const patient = await this.requirePatient(userId);

    await db.transaction(async (trx) => {
      const appt = await trx('appointments')
        .where({ id: appointmentId, patient_id: patient.id })
        .forUpdate()
        .first<{ id: string; slot_id: string; status: string }>();

      if (!appt) {
        throw new NotFoundError('Appointment booking not found');
      }

      if (appt.status !== 'PENDING_PAYMENT') {
        throw new BadRequestError(
          `Only pending reservations can be released (current status: ${appt.status})`,
          'INVALID_APPOINTMENT_STATE',
        );
      }

      const protectedPayment = await trx('payments')
        .where({ appointment_id: appt.id })
        .whereIn('status', ['AUTHORIZED', 'CAPTURED'])
        .first();

      if (protectedPayment) {
        throw new ConflictError(
          'Cannot release reservation because a payment has already been authorized or captured',
          'PAYMENT_ALREADY_IN_PROGRESS',
        );
      }

      await trx('appointments').where({ id: appt.id }).update({ status: 'EXPIRED' });
      await trx('appointment_status_history').insert({
        appointment_id: appt.id,
        from_status: 'PENDING_PAYMENT',
        to_status: 'EXPIRED',
        changed_by: userId,
        reason: 'Reservation released by patient prior to payment',
      });

      await trx('appointment_slots')
        .where({ id: appt.slot_id, status: 'HELD' })
        .update({
          status: 'AVAILABLE',
          held_until: null,
          held_by_patient_id: null,
          version: trx.raw('version + 1'),
        });
    });

    return { released: true };
  }

  async releaseExpiredReservationsBatch(limit = 50): Promise<number> {
    return db.transaction(async (trx) => {
      const expiredRows = await trx('appointments')
        .where({ status: 'PENDING_PAYMENT' })
        .andWhere('reservation_expires_at', '<=', trx.fn.now())
        .forUpdate()
        .skipLocked()
        .select<{ id: string; slot_id: string }[]>('id', 'slot_id')
        .limit(limit);

      let releasedCount = 0;

      for (const row of expiredRows) {
        const protectedPayment = await trx('payments')
          .where({ appointment_id: row.id })
          .whereIn('status', ['AUTHORIZED', 'CAPTURED'])
          .first();

        if (protectedPayment) {
          continue;
        }

        await trx('appointments').where({ id: row.id }).update({ status: 'EXPIRED' });
        await trx('appointment_status_history').insert({
          appointment_id: row.id,
          from_status: 'PENDING_PAYMENT',
          to_status: 'EXPIRED',
          reason: 'Reservation hold expired automatically',
        });

        await trx('appointment_slots')
          .where({ id: row.slot_id, status: 'HELD' })
          .update({
            status: 'AVAILABLE',
            held_until: null,
            held_by_patient_id: null,
            version: trx.raw('version + 1'),
          });

        releasedCount += 1;
      }

      return releasedCount;
    });
  }
}

export const appointmentsService = new AppointmentsService();
