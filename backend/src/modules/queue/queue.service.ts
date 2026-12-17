import type { Knex } from 'knex';
import type {
  AppointmentStatus,
  DoctorQueueSnapshotDto,
  DoctorQueueStateDto,
  PatientQueueStatusDto,
  UpdateDoctorQueueSettingsInput,
  UpdateQueueAppointmentStatusInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { emitQueueUpdated } from '../../realtime/socket';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { getLocalDateString } from '../../utils/timezone';
import { notificationsService } from '../notifications/notifications.service';
import { patientsRepository } from '../patients/patients.repository';
import {
  computeQueueMetrics,
  QUEUE_ESTIMATE_DISCLAIMER,
  type QueueCalculationEntry,
} from './queue.calculator';

interface DoctorBasicRow {
  id: string;
  user_id: string;
  full_name: string;
  clinic_name: string;
  clinic_address: string;
  city: string;
  timezone: string;
  consultation_duration_mins: number;
}

interface QueueStateDbRow {
  id: string;
  doctor_id: string;
  queue_date: string | Date;
  is_paused: boolean;
  estimated_consultation_mins: number;
  delay_mins: number;
  pause_reason: string | null;
  updated_at: Date;
}

interface QueueAppointmentDbRow {
  id: string;
  booking_reference: string;
  patient_id: string;
  doctor_id: string;
  appointment_date: string | Date;
  scheduled_start_utc: Date | string;
  scheduled_end_utc: Date | string;
  status: AppointmentStatus;
  queue_number: number | null;
  estimated_duration_mins: number;
  checked_in_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  patient_user_id: string;
  patient_name: string;
  patient_phone: string | null;
  service_name: string | null;
}

const ACTIVE_QUEUE_STATUSES: AppointmentStatus[] = [
  'CONFIRMED',
  'ARRIVED',
  'IN_CONSULTATION',
  'COMPLETED',
  'NO_SHOW',
];

const ALLOWED_TRANSITIONS: Record<
  UpdateQueueAppointmentStatusInput['status'],
  AppointmentStatus[]
> = {
  ARRIVED: ['CONFIRMED'],
  IN_CONSULTATION: ['CONFIRMED', 'ARRIVED'],
  COMPLETED: ['IN_CONSULTATION', 'ARRIVED'],
  NO_SHOW: ['CONFIRMED', 'ARRIVED'],
};

export async function assignNextQueueNumberInTrx(
  trx: Knex.Transaction,
  doctorId: string,
  appointmentDateStr: string,
): Promise<number> {
  // Lock parent doctor row to serialize token assignment for (doctorId, appointmentDate)
  await trx('doctors').where({ id: doctorId }).forUpdate().first('id');

  const maxRow = await trx('appointments')
    .where({ doctor_id: doctorId, appointment_date: appointmentDateStr })
    .whereNotNull('queue_number')
    .max<{ max_q: number | null }>('queue_number as max_q')
    .first();

  return Number(maxRow?.max_q ?? 0) + 1;
}

export class QueueService {
  private async getDoctorByUserId(userId: string): Promise<DoctorBasicRow> {
    const doc = await db<DoctorBasicRow>('doctors')
      .where({ user_id: userId })
      .select(
        'id',
        'user_id',
        'full_name',
        'clinic_name',
        'clinic_address',
        'city',
        'timezone',
        'consultation_duration_mins',
      )
      .first();

    if (!doc) {
      throw new NotFoundError('Doctor profile not found');
    }
    return doc;
  }

  private async ensureMissingQueueNumbersForDate(
    doctorId: string,
    queueDate: string,
  ): Promise<void> {
    const missing = await db('appointments')
      .where({ doctor_id: doctorId, appointment_date: queueDate })
      .whereIn('status', ACTIVE_QUEUE_STATUSES)
      .whereNull('queue_number')
      .first<{ id: string }>('id');

    if (!missing) return;

    await db.transaction(async (trx) => {
      await trx('doctors').where({ id: doctorId }).forUpdate().first('id');

      const rowsToAssign = await trx('appointments')
        .where({ doctor_id: doctorId, appointment_date: queueDate })
        .whereIn('status', ACTIVE_QUEUE_STATUSES)
        .whereNull('queue_number')
        .orderBy('scheduled_start_utc', 'asc')
        .forUpdate()
        .select<{ id: string }[]>('id');

      if (rowsToAssign.length === 0) return;

      const maxRow = await trx('appointments')
        .where({ doctor_id: doctorId, appointment_date: queueDate })
        .whereNotNull('queue_number')
        .max<{ max_q: number | null }>('queue_number as max_q')
        .first();

      let nextToken = Number(maxRow?.max_q ?? 0) + 1;
      for (const row of rowsToAssign) {
        await trx('appointments').where({ id: row.id }).update({ queue_number: nextToken });
        nextToken += 1;
      }
    });
  }

  private async getOrInitQueueState(
    doctorId: string,
    queueDate: string,
    defaultDurationMins: number,
    trx: Knex | Knex.Transaction = db,
  ): Promise<QueueStateDbRow> {
    const existing = await trx<QueueStateDbRow>('doctor_queue_states')
      .where({ doctor_id: doctorId, queue_date: queueDate })
      .first();

    if (existing) {
      return existing;
    }

    await trx('doctor_queue_states')
      .insert({
        doctor_id: doctorId,
        queue_date: queueDate,
        is_paused: false,
        estimated_consultation_mins: Math.max(5, defaultDurationMins || 15),
        delay_mins: 0,
      })
      .onConflict(['doctor_id', 'queue_date'])
      .ignore();

    const row = await trx<QueueStateDbRow>('doctor_queue_states')
      .where({ doctor_id: doctorId, queue_date: queueDate })
      .first();

    if (!row) {
      throw new Error('Failed to initialize queue state');
    }
    return row;
  }

  private async buildSnapshotForDoctorDate(
    doctor: DoctorBasicRow,
    queueDate: string,
  ): Promise<{
    snapshot: DoctorQueueSnapshotDto;
    computed: ReturnType<typeof computeQueueMetrics>;
  }> {
    await this.ensureMissingQueueNumbersForDate(doctor.id, queueDate);

    const stateRow = await this.getOrInitQueueState(
      doctor.id,
      queueDate,
      doctor.consultation_duration_mins,
    );

    const rows = await db('appointments as a')
      .join('patients as p', 'a.patient_id', 'p.id')
      .join('users as u', 'p.user_id', 'u.id')
      .leftJoin('doctor_services as srv', 'a.service_id', 'srv.id')
      .where({ 'a.doctor_id': doctor.id, 'a.appointment_date': queueDate })
      .whereIn('a.status', ACTIVE_QUEUE_STATUSES)
      .select<QueueAppointmentDbRow[]>(
        'a.id',
        'a.booking_reference',
        'a.patient_id',
        'a.doctor_id',
        'a.appointment_date',
        'a.scheduled_start_utc',
        'a.scheduled_end_utc',
        'a.status',
        'a.queue_number',
        'a.estimated_duration_mins',
        'a.checked_in_at',
        'a.started_at',
        'a.completed_at',
        'u.id as patient_user_id',
        'p.full_name as patient_name',
        'u.phone as patient_phone',
        'srv.name as service_name',
      );

    const calcEntries: QueueCalculationEntry[] = rows.map((row) => ({
      appointmentId: row.id,
      bookingReference: row.booking_reference,
      patientUserId: row.patient_user_id,
      queueNumber: row.queue_number !== null ? Number(row.queue_number) : null,
      status: row.status,
      patientName: row.patient_name,
      patientPhone: row.patient_phone ?? null,
      serviceName: row.service_name ?? null,
      scheduledStartUtc: new Date(row.scheduled_start_utc),
      scheduledEndUtc: new Date(row.scheduled_end_utc),
      estimatedDurationMins: Number(row.estimated_duration_mins),
      checkedInAt: row.checked_in_at ? new Date(row.checked_in_at) : null,
      startedAt: row.started_at ? new Date(row.started_at) : null,
      completedAt: row.completed_at ? new Date(row.completed_at) : null,
    }));

    const computed = computeQueueMetrics(calcEntries, {
      estimatedConsultationMins: Number(stateRow.estimated_consultation_mins),
      delayMins: Number(stateRow.delay_mins),
      isPaused: Boolean(stateRow.is_paused),
    });

    const stateDto: DoctorQueueStateDto = {
      doctorId: doctor.id,
      queueDate,
      isPaused: Boolean(stateRow.is_paused),
      pauseReason: stateRow.pause_reason ?? null,
      estimatedConsultationMins: Number(stateRow.estimated_consultation_mins),
      delayMins: Number(stateRow.delay_mins),
      currentServingToken: computed.currentServingToken,
      nowServingAppointmentId: computed.nowServingAppointmentId,
      updatedAt: new Date(stateRow.updated_at).toISOString(),
    };

    return {
      snapshot: {
        state: stateDto,
        summary: computed.summary,
        items: computed.orderedItems,
        estimateDisclaimer: QUEUE_ESTIMATE_DISCLAIMER,
      },
      computed,
    };
  }

  private async notifyApproachingPatientsSafely(
    snapshot: DoctorQueueSnapshotDto,
    computed: ReturnType<typeof computeQueueMetrics>,
  ): Promise<void> {
    const candidates = snapshot.items.filter((item) => {
      if (item.status !== 'CONFIRMED' && item.status !== 'ARRIVED') return false;
      const meta = computed.entryMetaByAppointmentId.get(item.appointmentId);
      return meta !== undefined && meta.patientsAhead <= 1;
    });

    await Promise.allSettled(
      candidates.map((item) => {
        const meta = computed.entryMetaByAppointmentId.get(item.appointmentId)!;
        return notificationsService.notifyTurnApproaching(
          item.appointmentId,
          meta.patientsAhead,
          meta.estimatedWaitMins,
        );
      }),
    );
  }

  async getDoctorTodayQueue(userId: string, dateStr?: string): Promise<DoctorQueueSnapshotDto> {
    const doctor = await this.getDoctorByUserId(userId);
    const targetDate = dateStr ?? getLocalDateString(new Date(), doctor.timezone || 'Asia/Kolkata');
    const { snapshot } = await this.buildSnapshotForDoctorDate(doctor, targetDate);
    return snapshot;
  }

  async transitionAppointmentStatus(
    userId: string,
    appointmentId: string,
    input: UpdateQueueAppointmentStatusInput,
  ): Promise<DoctorQueueSnapshotDto> {
    const doctor = await this.getDoctorByUserId(userId);

    const queueDate = await db.transaction(async (trx) => {
      const appt = await trx('appointments')
        .where({ id: appointmentId, doctor_id: doctor.id })
        .forUpdate()
        .first<{
          id: string;
          doctor_id: string;
          appointment_date: string | Date;
          status: AppointmentStatus;
          queue_number: number | null;
          checked_in_at: Date | null;
        }>();

      if (!appt) {
        throw new NotFoundError('Appointment not found for this doctor');
      }

      const apptDateStr = String(appt.appointment_date).slice(0, 10);
      const allowedFrom = ALLOWED_TRANSITIONS[input.status];
      if (!allowedFrom.includes(appt.status)) {
        throw new ConflictError(
          `Cannot mark appointment as ${input.status} when current status is ${appt.status}`,
          'INVALID_QUEUE_TRANSITION',
        );
      }

      if (input.status === 'IN_CONSULTATION') {
        const activeOther = await trx('appointments')
          .where({
            doctor_id: doctor.id,
            appointment_date: apptDateStr,
            status: 'IN_CONSULTATION',
          })
          .whereNot({ id: appt.id })
          .first<{ id: string; booking_reference: string }>();

        if (activeOther) {
          throw new ConflictError(
            `Another consultation (${activeOther.booking_reference}) is currently in progress. Complete it or use Next Patient.`,
            'CONSULTATION_ALREADY_ACTIVE',
          );
        }
      }

      let queueNumber = appt.queue_number;
      if (queueNumber === null) {
        queueNumber = await assignNextQueueNumberInTrx(trx, doctor.id, apptDateStr);
      }

      const updates: Record<string, unknown> = {
        status: input.status,
        queue_number: queueNumber,
      };

      if (input.status === 'ARRIVED') {
        updates.checked_in_at = appt.checked_in_at ?? trx.fn.now();
      } else if (input.status === 'IN_CONSULTATION') {
        updates.checked_in_at = appt.checked_in_at ?? trx.fn.now();
        updates.started_at = trx.fn.now();
      } else if (input.status === 'COMPLETED') {
        updates.completed_at = trx.fn.now();
      }

      await trx('appointments').where({ id: appt.id }).update(updates);

      await trx('appointment_status_history').insert({
        appointment_id: appt.id,
        from_status: appt.status,
        to_status: input.status,
        changed_by: userId,
        reason: input.note ?? `Queue status updated to ${input.status} by doctor`,
      });

      return apptDateStr;
    });

    const { snapshot, computed } = await this.buildSnapshotForDoctorDate(doctor, queueDate);
    emitQueueUpdated(doctor.id, queueDate);
    await this.notifyApproachingPatientsSafely(snapshot, computed);
    return snapshot;
  }

  async moveToNextPatient(
    userId: string,
    dateStr?: string,
  ): Promise<{
    completedAppointmentId: string | null;
    nextAppointmentId: string | null;
    snapshot: DoctorQueueSnapshotDto;
  }> {
    const doctor = await this.getDoctorByUserId(userId);
    const targetDate = dateStr ?? getLocalDateString(new Date(), doctor.timezone || 'Asia/Kolkata');

    await this.ensureMissingQueueNumbersForDate(doctor.id, targetDate);

    const result = await db.transaction(async (trx) => {
      await trx('doctors').where({ id: doctor.id }).forUpdate().first('id');

      const dayRows = await trx('appointments')
        .where({ doctor_id: doctor.id, appointment_date: targetDate })
        .whereIn('status', ['IN_CONSULTATION', 'ARRIVED', 'CONFIRMED'])
        .forUpdate()
        .select<{
          id: string;
          status: AppointmentStatus;
          queue_number: number | null;
          scheduled_start_utc: Date;
          checked_in_at: Date | null;
        }[]>('id', 'status', 'queue_number', 'scheduled_start_utc', 'checked_in_at');

      const currentInConsult = dayRows.find((r) => r.status === 'IN_CONSULTATION') ?? null;
      let completedAppointmentId: string | null = null;

      if (currentInConsult) {
        await trx('appointments')
          .where({ id: currentInConsult.id })
          .update({
            status: 'COMPLETED',
            completed_at: trx.fn.now(),
          });

        await trx('appointment_status_history').insert({
          appointment_id: currentInConsult.id,
          from_status: 'IN_CONSULTATION',
          to_status: 'COMPLETED',
          changed_by: userId,
          reason: 'Consultation completed via Move to Next Patient',
        });

        completedAppointmentId = currentInConsult.id;
      }

      const waitingCandidates = dayRows
        .filter((r) => r.status === 'ARRIVED' || r.status === 'CONFIRMED')
        .sort((a, b) => {
          const aArrived = a.status === 'ARRIVED' ? 0 : 1;
          const bArrived = b.status === 'ARRIVED' ? 0 : 1;
          if (aArrived !== bArrived) return aArrived - bArrived;
          const qa = a.queue_number ?? Number.MAX_SAFE_INTEGER;
          const qb = b.queue_number ?? Number.MAX_SAFE_INTEGER;
          if (qa !== qb) return qa - qb;
          return new Date(a.scheduled_start_utc).getTime() - new Date(b.scheduled_start_utc).getTime();
        });

      const nextCandidate = waitingCandidates[0] ?? null;
      let nextAppointmentId: string | null = null;

      if (nextCandidate) {
        await trx('appointments')
          .where({ id: nextCandidate.id })
          .update({
            status: 'IN_CONSULTATION',
            checked_in_at: nextCandidate.checked_in_at ?? trx.fn.now(),
            started_at: trx.fn.now(),
          });

        await trx('appointment_status_history').insert({
          appointment_id: nextCandidate.id,
          from_status: nextCandidate.status,
          to_status: 'IN_CONSULTATION',
          changed_by: userId,
          reason: 'Called into consultation via Move to Next Patient',
        });

        nextAppointmentId = nextCandidate.id;
      }

      return { completedAppointmentId, nextAppointmentId };
    });

    const { snapshot, computed } = await this.buildSnapshotForDoctorDate(doctor, targetDate);
    emitQueueUpdated(doctor.id, targetDate);
    await this.notifyApproachingPatientsSafely(snapshot, computed);

    return {
      completedAppointmentId: result.completedAppointmentId,
      nextAppointmentId: result.nextAppointmentId,
      snapshot,
    };
  }

  async updateDoctorQueueSettings(
    userId: string,
    input: UpdateDoctorQueueSettingsInput,
  ): Promise<DoctorQueueSnapshotDto> {
    const doctor = await this.getDoctorByUserId(userId);
    const targetDate =
      input.queueDate ?? getLocalDateString(new Date(), doctor.timezone || 'Asia/Kolkata');

    const { delayIncreasedOrPaused, delayMinsToNotify, pauseReasonNote } = await db.transaction(
      async (trx) => {
        const currentState = await this.getOrInitQueueState(
          doctor.id,
          targetDate,
          doctor.consultation_duration_mins,
          trx,
        );

        const nextIsPaused =
          input.isPaused !== undefined ? input.isPaused : currentState.is_paused;
        const nextPauseReason =
          input.pauseReason !== undefined
            ? input.pauseReason
            : nextIsPaused
              ? currentState.pause_reason
              : null;
        const nextConsultMins =
          input.estimatedConsultationMins !== undefined
            ? input.estimatedConsultationMins
            : Number(currentState.estimated_consultation_mins);
        const nextDelayMins =
          input.delayMins !== undefined ? input.delayMins : Number(currentState.delay_mins);

        await trx('doctor_queue_states')
          .where({ id: currentState.id })
          .update({
            is_paused: nextIsPaused,
            pause_reason: nextPauseReason,
            estimated_consultation_mins: nextConsultMins,
            delay_mins: nextDelayMins,
            updated_by: userId,
          });

        const hasNewDelay = nextDelayMins > Number(currentState.delay_mins) && nextDelayMins > 0;
        const newlyPaused = nextIsPaused && !currentState.is_paused;

        return {
          delayIncreasedOrPaused: hasNewDelay || newlyPaused,
          delayMinsToNotify: nextDelayMins,
          pauseReasonNote: nextPauseReason ?? undefined,
        };
      },
    );

    const { snapshot } = await this.buildSnapshotForDoctorDate(doctor, targetDate);
    emitQueueUpdated(doctor.id, targetDate);

    if (delayIncreasedOrPaused && input.notifyDelayPatients !== false) {
      const waitingItems = snapshot.items.filter(
        (item) => item.status === 'CONFIRMED' || item.status === 'ARRIVED',
      );
      await Promise.allSettled(
        waitingItems.map((item) =>
          notificationsService.notifyAppointmentDelay(
            item.appointmentId,
            delayMinsToNotify,
            pauseReasonNote,
          ),
        ),
      );
    }

    return snapshot;
  }

  private async buildPatientQueueStatus(
    appointmentId: string,
    patientId: string,
  ): Promise<PatientQueueStatusDto> {
    const apptRow = await db('appointments as a')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .leftJoin('doctor_specializations as ds', function joinPrimarySpec() {
        this.on('ds.doctor_id', '=', 'd.id').andOnVal('ds.is_primary', '=', true);
      })
      .leftJoin('specializations as s', 'ds.specialization_id', 's.id')
      .where({ 'a.id': appointmentId, 'a.patient_id': patientId })
      .select<{
        id: string;
        booking_reference: string;
        appointment_date: string | Date;
        status: AppointmentStatus;
        queue_number: number | null;
        scheduled_start_utc: Date | string;
        scheduled_end_utc: Date | string;
        doctor_id: string;
        doctor_user_id: string;
        doctor_name: string;
        doctor_spec: string | null;
        clinic_name: string;
        clinic_address: string;
        city: string;
        timezone: string;
        consultation_duration_mins: number;
      }>(
        'a.id',
        'a.booking_reference',
        'a.appointment_date',
        'a.status',
        'a.queue_number',
        'a.scheduled_start_utc',
        'a.scheduled_end_utc',
        'd.id as doctor_id',
        'd.user_id as doctor_user_id',
        'd.full_name as doctor_name',
        's.name as doctor_spec',
        'd.clinic_name',
        'd.clinic_address',
        'd.city',
        'd.timezone',
        'd.consultation_duration_mins',
      )
      .first();

    if (!apptRow) {
      throw new NotFoundError('Appointment booking not found');
    }

    const queueDate = String(apptRow.appointment_date).slice(0, 10);
    const doctorBasic: DoctorBasicRow = {
      id: apptRow.doctor_id,
      user_id: apptRow.doctor_user_id,
      full_name: apptRow.doctor_name,
      clinic_name: apptRow.clinic_name,
      clinic_address: apptRow.clinic_address,
      city: apptRow.city,
      timezone: apptRow.timezone || 'Asia/Kolkata',
      consultation_duration_mins: Number(apptRow.consultation_duration_mins),
    };

    const { snapshot, computed } = await this.buildSnapshotForDoctorDate(doctorBasic, queueDate);
    const targetItem = snapshot.items.find((item) => item.appointmentId === apptRow.id);
    const meta = computed.entryMetaByAppointmentId.get(apptRow.id);

    if (
      apptRow.status !== 'CONFIRMED' &&
      apptRow.status !== 'ARRIVED' &&
      apptRow.status !== 'IN_CONSULTATION' &&
      apptRow.status !== 'COMPLETED' &&
      apptRow.status !== 'NO_SHOW'
    ) {
      throw new BadRequestError(
        `Live queue is not available while appointment status is ${apptRow.status}`,
        'QUEUE_UNAVAILABLE_FOR_STATUS',
      );
    }

    return {
      appointmentId: apptRow.id,
      bookingReference: apptRow.booking_reference,
      appointmentDate: queueDate,
      status: apptRow.status,
      queueNumber: targetItem?.queueNumber ?? (apptRow.queue_number !== null ? Number(apptRow.queue_number) : null),
      currentQueuePosition: meta?.currentQueuePosition ?? null,
      patientsAhead: meta?.patientsAhead ?? 0,
      currentServingToken: snapshot.state.currentServingToken,
      estimatedWaitMins: meta?.estimatedWaitMins ?? null,
      estimatedConsultationMins: computed.effectiveConsultationMins,
      delayMins: snapshot.state.delayMins,
      isQueuePaused: snapshot.state.isPaused,
      pauseReason: snapshot.state.pauseReason,
      estimateDisclaimer: QUEUE_ESTIMATE_DISCLAIMER,
      scheduledStartUtc: new Date(apptRow.scheduled_start_utc).toISOString(),
      scheduledEndUtc: new Date(apptRow.scheduled_end_utc).toISOString(),
      doctor: {
        id: apptRow.doctor_id,
        fullName: apptRow.doctor_name,
        primarySpecialization: apptRow.doctor_spec ?? null,
        clinicName: apptRow.clinic_name,
        clinicAddress: apptRow.clinic_address,
        city: apptRow.city,
        timezone: doctorBasic.timezone,
      },
      updatedAt: snapshot.state.updatedAt,
    };
  }

  async getPatientAppointmentQueueStatus(
    userId: string,
    appointmentId: string,
  ): Promise<PatientQueueStatusDto> {
    const patient = await patientsRepository.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }
    return this.buildPatientQueueStatus(appointmentId, patient.id);
  }

  async listPatientActiveQueues(userId: string): Promise<PatientQueueStatusDto[]> {
    const patient = await patientsRepository.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }

    const activeRows = await db('appointments as a')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .where({ 'a.patient_id': patient.id })
      .whereIn('a.status', ['CONFIRMED', 'ARRIVED', 'IN_CONSULTATION'])
      .select<{ id: string; appointment_date: string | Date; timezone: string }[]>(
        'a.id',
        'a.appointment_date',
        'd.timezone',
      )
      .orderBy('a.scheduled_start_utc', 'asc');

    const todaysIds = activeRows
      .filter((row) => {
        const docToday = getLocalDateString(new Date(), row.timezone || 'Asia/Kolkata');
        return String(row.appointment_date).slice(0, 10) === docToday;
      })
      .map((r) => r.id);

    const results: PatientQueueStatusDto[] = [];
    for (const id of todaysIds) {
      results.push(await this.buildPatientQueueStatus(id, patient.id));
    }
    return results;
  }
}

export const queueService = new QueueService();
