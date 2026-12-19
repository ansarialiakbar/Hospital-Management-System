import type { Knex } from 'knex';
import type {
  AppointmentAuditDetail,
  AppointmentAuditEntry,
  AppointmentStatus,
  AvailableRescheduleSession,
  AvailableRescheduleSlot,
  PaginatedResponse,
  PatientAppointmentItem,
  PatientDashboardOverview,
  PatientPaymentItem,
  PatientProfile,
  PatientReceiptData,
  PaymentStatus,
  RefundStatus,
  RefundSummary,
  UpdatePatientProfileInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { ConflictError, NotFoundError } from '../../utils/errors';
import { addDaysToDateString, getLocalDateString } from '../../utils/timezone';
import { availabilityRepository } from '../availability/availability.repository';
import { buildSessionsForDateFromRules } from '../availability/availability.service';
import { notificationsRepository } from '../notifications/notifications.repository';

export interface PatientRecord {
  id: string;
  user_id: string;
  full_name: string;
  date_of_birth: Date | string | null;
  gender: string | null;
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  preferred_language: string;
}

interface AppointmentJoinedRow {
  id: string;
  booking_reference: string;
  appointment_date: Date | string;
  scheduled_start_utc: Date;
  scheduled_end_utc: Date;
  status: AppointmentStatus;
  queue_number: number | null;
  estimated_duration_mins: number;
  consultation_fee_paise: number;
  reason_for_visit: string | null;
  cancellation_reason: string | null;
  cancelled_at: Date | null;
  doctor_id: string;
  doctor_slug: string;
  doctor_name: string;
  doctor_specialization: string | null;
  clinic_name: string;
  clinic_address: string;
  city: string;
  state: string;
  timezone: string;
  payment_id: string | null;
  payment_status: PaymentStatus | null;
  payment_amount_paise: number | null;
  payment_currency: string | null;
  payment_receipt_number: string | null;
}

async function loadRefundsByPaymentIds(
  paymentIds: string[],
  trx: Knex | Knex.Transaction = db,
): Promise<Map<string, RefundSummary[]>> {
  const map = new Map<string, RefundSummary[]>();
  if (paymentIds.length === 0) return map;

  const rows = await trx('refunds')
    .whereIn('payment_id', paymentIds)
    .orderBy('created_at', 'desc')
    .select<{
      id: string;
      payment_id: string;
      appointment_id: string;
      razorpay_refund_id: string | null;
      amount_paise: number;
      status: RefundStatus;
      reason: string;
      processed_at: Date | null;
      created_at: Date;
    }[]>(
      'id',
      'payment_id',
      'appointment_id',
      'razorpay_refund_id',
      'amount_paise',
      'status',
      'reason',
      'processed_at',
      'created_at',
    );

  for (const row of rows) {
    const item: RefundSummary = {
      id: row.id,
      paymentId: row.payment_id,
      appointmentId: row.appointment_id,
      razorpayRefundId: row.razorpay_refund_id,
      amountPaise: Number(row.amount_paise),
      status: row.status,
      reason: row.reason,
      processedAt: row.processed_at ? new Date(row.processed_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    };
    const existing = map.get(row.payment_id) ?? [];
    existing.push(item);
    map.set(row.payment_id, existing);
  }

  return map;
}

function summarizeRefundsForPayment(refunds: RefundSummary[]): {
  latestRefundStatus: RefundStatus | null;
  refundedAmountPaise: number;
  razorpayRefundId: string | null;
} {
  const refundedAmountPaise = refunds
    .filter((r) => r.status === 'PROCESSED' || r.status === 'INITIATED')
    .reduce((sum, r) => sum + r.amountPaise, 0);
  const latest = refunds[0] ?? null;
  return {
    latestRefundStatus: latest?.status ?? null,
    refundedAmountPaise,
    razorpayRefundId: latest?.razorpayRefundId ?? null,
  };
}

function mapAppointmentRow(
  row: AppointmentJoinedRow,
  refundMap?: Map<string, RefundSummary[]>,
): PatientAppointmentItem {
  const paymentRefunds = row.payment_id ? (refundMap?.get(row.payment_id) ?? []) : [];
  const refundSummary = summarizeRefundsForPayment(paymentRefunds);
  return {
    id: row.id,
    bookingReference: row.booking_reference,
    appointmentDate: new Date(row.appointment_date).toISOString().slice(0, 10),
    scheduledStartUtc: new Date(row.scheduled_start_utc).toISOString(),
    scheduledEndUtc: new Date(row.scheduled_end_utc).toISOString(),
    status: row.status,
    queueNumber: row.queue_number,
    estimatedDurationMins: row.estimated_duration_mins,
    consultationFeePaise: row.consultation_fee_paise,
    reasonForVisit: row.reason_for_visit,
    cancellationReason: row.cancellation_reason,
    cancelledAt: row.cancelled_at ? new Date(row.cancelled_at).toISOString() : null,
    doctor: {
      id: row.doctor_id,
      slug: row.doctor_slug,
      fullName: row.doctor_name,
      specialization: row.doctor_specialization,
      clinicName: row.clinic_name,
      clinicAddress: row.clinic_address,
      city: row.city,
      state: row.state,
      timezone: row.timezone,
    },
    payment: row.payment_id
      ? {
          id: row.payment_id,
          status: row.payment_status as PaymentStatus,
          amountPaise: Number(row.payment_amount_paise ?? 0),
          currency: row.payment_currency ?? 'INR',
          receiptNumber: row.payment_receipt_number,
          latestRefundStatus: refundSummary.latestRefundStatus,
          refundedAmountPaise: refundSummary.refundedAmountPaise,
          razorpayRefundId: refundSummary.razorpayRefundId,
        }
      : null,
  };
}

export function mapPatientToDto(row: PatientRecord): PatientProfile {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    dateOfBirth: row.date_of_birth
      ? new Date(row.date_of_birth).toISOString().slice(0, 10)
      : null,
    gender: row.gender,
    bloodGroup: row.blood_group,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactPhone: row.emergency_contact_phone,
    addressLine: row.address_line,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    preferredLanguage: row.preferred_language,
  };
}

const UPCOMING_STATUSES: AppointmentStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ARRIVED',
  'IN_CONSULTATION',
];

export class PatientsRepository {
  async create(
    input: { userId: string; fullName: string },
    trx: Knex | Knex.Transaction = db,
  ): Promise<PatientRecord> {
    const [created] = await trx<PatientRecord>('patients')
      .insert({
        user_id: input.userId,
        full_name: input.fullName,
      })
      .returning('*');

    if (!created) {
      throw new Error('Failed to create patient profile');
    }
    return created;
  }

  async findByUserId(
    userId: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<PatientRecord | undefined> {
    return trx<PatientRecord>('patients').where({ user_id: userId }).first();
  }

  async updateByUserId(
    userId: string,
    input: UpdatePatientProfileInput,
  ): Promise<PatientRecord> {
    return db.transaction(async (trx) => {
      if (input.phone !== undefined) {
        const existingPhone = await trx('users')
          .where({ phone: input.phone })
          .whereNot({ id: userId })
          .first();
        if (existingPhone) {
          throw new ConflictError('Phone number is already registered to another account', 'PHONE_EXISTS');
        }
        await trx('users').where({ id: userId }).update({ phone: input.phone });
      }

      const updates: Record<string, unknown> = {};
      if (input.fullName !== undefined) updates.full_name = input.fullName;
      if (input.dateOfBirth !== undefined) updates.date_of_birth = input.dateOfBirth;
      if (input.gender !== undefined) updates.gender = input.gender;
      if (input.bloodGroup !== undefined) updates.blood_group = input.bloodGroup;
      if (input.emergencyContactName !== undefined) {
        updates.emergency_contact_name = input.emergencyContactName;
      }
      if (input.emergencyContactPhone !== undefined) {
        updates.emergency_contact_phone = input.emergencyContactPhone;
      }
      if (input.addressLine !== undefined) updates.address_line = input.addressLine;
      if (input.city !== undefined) updates.city = input.city;
      if (input.state !== undefined) updates.state = input.state;
      if (input.postalCode !== undefined) updates.postal_code = input.postalCode;
      if (input.preferredLanguage !== undefined) {
        updates.preferred_language = input.preferredLanguage;
      }

      let updated: PatientRecord | undefined;
      if (Object.keys(updates).length > 0) {
        [updated] = await trx<PatientRecord>('patients')
          .where({ user_id: userId })
          .update(updates)
          .returning('*');
      } else {
        updated = await this.findByUserId(userId, trx);
      }

      if (!updated) {
        throw new NotFoundError('Patient profile not found');
      }
      return updated;
    });
  }

  private baseAppointmentsQuery(patientId: string) {
    return db('appointments as a')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .leftJoin('doctor_specializations as ds', function joinPrimarySpec() {
        this.on('ds.doctor_id', '=', 'd.id').andOnVal('ds.is_primary', '=', true);
      })
      .leftJoin('specializations as s', 'ds.specialization_id', 's.id')
      .leftJoin('payments as p', function joinLatestPayment() {
        this.on('p.appointment_id', '=', 'a.id').andOnIn('p.status', [
          'CREATED',
          'AUTHORIZED',
          'CAPTURED',
          'REFUND_PENDING',
          'PARTIALLY_REFUNDED',
          'REFUNDED',
        ]);
      })
      .where('a.patient_id', patientId)
      .select<AppointmentJoinedRow[]>(
        'a.id',
        'a.booking_reference',
        'a.appointment_date',
        'a.scheduled_start_utc',
        'a.scheduled_end_utc',
        'a.status',
        'a.queue_number',
        'a.estimated_duration_mins',
        'a.consultation_fee_paise',
        'a.reason_for_visit',
        'a.cancellation_reason',
        'a.cancelled_at',
        'd.id as doctor_id',
        'd.slug as doctor_slug',
        'd.full_name as doctor_name',
        's.name as doctor_specialization',
        'd.clinic_name',
        'd.clinic_address',
        'd.city',
        'd.state',
        'd.timezone',
        'p.id as payment_id',
        'p.status as payment_status',
        'p.amount_paise as payment_amount_paise',
        'p.currency as payment_currency',
        'p.receipt_number as payment_receipt_number',
      );
  }

  async getDashboardOverview(userId: string): Promise<PatientDashboardOverview> {
    const patient = await this.findByUserId(userId);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }

    const [statsRow, paidRow, unreadNotifications, nextApptRow, recentNotificationsRes] =
      await Promise.all([
        db('appointments')
          .where({ patient_id: patient.id })
          .select(
            db.raw(
              `COUNT(*) FILTER (WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED', 'ARRIVED', 'IN_CONSULTATION') AND scheduled_start_utc >= NOW()) AS upcoming_count`,
            ),
            db.raw(`COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed_count`),
            db.raw(
              `COUNT(*) FILTER (WHERE status IN ('CANCELLED_BY_PATIENT', 'CANCELLED_BY_DOCTOR')) AS cancelled_count`,
            ),
          )
          .first<{ upcoming_count: string; completed_count: string; cancelled_count: string }>(),
        db('payments')
          .where({ patient_id: patient.id })
          .whereIn('status', ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUND_PENDING'])
          .sum<{ total_paid: string | null }>('amount_paise as total_paid')
          .first(),
        notificationsRepository.countUnreadInApp(userId),
        this.baseAppointmentsQuery(patient.id)
          .whereIn('a.status', UPCOMING_STATUSES)
          .andWhere('a.scheduled_start_utc', '>=', db.fn.now())
          .orderBy('a.scheduled_start_utc', 'asc')
          .first(),
        notificationsRepository.listByUser(userId, { page: 1, limit: 5 }),
      ]);

    return {
      patientName: patient.full_name,
      stats: {
        upcomingAppointments: Number(statsRow?.upcoming_count ?? 0),
        completedAppointments: Number(statsRow?.completed_count ?? 0),
        cancelledAppointments: Number(statsRow?.cancelled_count ?? 0),
        unreadNotifications,
        totalPaidPaise: Number(paidRow?.total_paid ?? 0),
      },
      nextAppointment: nextApptRow ? mapAppointmentRow(nextApptRow) : null,
      recentNotifications: recentNotificationsRes.items,
    };
  }

  async listAppointments(
    patientId: string,
    options: { scope: 'upcoming' | 'past' | 'all'; page: number; limit: number },
  ): Promise<PaginatedResponse<PatientAppointmentItem>> {
    const query = this.baseAppointmentsQuery(patientId);
    const countQuery = db('appointments as a').where('a.patient_id', patientId);

    if (options.scope === 'upcoming') {
      query.whereIn('a.status', UPCOMING_STATUSES).andWhere('a.scheduled_start_utc', '>=', db.fn.now());
      countQuery
        .whereIn('a.status', UPCOMING_STATUSES)
        .andWhere('a.scheduled_start_utc', '>=', db.fn.now());
      query.orderBy('a.scheduled_start_utc', 'asc');
    } else if (options.scope === 'past') {
      query.where(function pastFilter() {
        this.whereNotIn('a.status', UPCOMING_STATUSES).orWhere('a.scheduled_start_utc', '<', db.fn.now());
      });
      countQuery.where(function pastFilterCount() {
        this.whereNotIn('a.status', UPCOMING_STATUSES).orWhere('a.scheduled_start_utc', '<', db.fn.now());
      });
      query.orderBy('a.scheduled_start_utc', 'desc');
    } else {
      query.orderBy('a.scheduled_start_utc', 'desc');
    }

    const countRow = await countQuery.count<{ total: string }>('a.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (options.page - 1) * options.limit;

    const rows = await query.limit(options.limit).offset(offset);
    const paymentIds = rows.map((r) => r.payment_id).filter((id): id is string => Boolean(id));
    const refundMap = await loadRefundsByPaymentIds(paymentIds);

    return {
      items: rows.map((row) => mapAppointmentRow(row, refundMap)),
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.limit)),
      },
    };
  }

  async findAppointmentByIdForPatient(
    patientId: string,
    appointmentId: string,
  ): Promise<PatientAppointmentItem | null> {
    const row = await this.baseAppointmentsQuery(patientId).where('a.id', appointmentId).first();
    if (!row) return null;
    const refundMap = row.payment_id
      ? await loadRefundsByPaymentIds([row.payment_id])
      : undefined;
    return mapAppointmentRow(row, refundMap);
  }

  async getAppointmentAuditDetail(
    patientId: string,
    appointmentId: string,
  ): Promise<AppointmentAuditDetail | null> {
    const appt = await db('appointments')
      .where({ id: appointmentId, patient_id: patientId })
      .first<{ id: string; booking_reference: string; status: AppointmentStatus }>(
        'id',
        'booking_reference',
        'status',
      );

    if (!appt) return null;

    const [historyRows, refundRows] = await Promise.all([
      db('appointment_status_history as h')
        .leftJoin('users as u', 'h.changed_by', 'u.id')
        .leftJoin('patients as p', 'p.user_id', 'u.id')
        .leftJoin('doctors as d', 'd.user_id', 'u.id')
        .where('h.appointment_id', appointmentId)
        .orderBy('h.created_at', 'asc')
        .select<{
          id: string;
          from_status: AppointmentStatus | null;
          to_status: AppointmentStatus;
          reason: string | null;
          metadata: Record<string, unknown> | string | null;
          created_at: Date;
          user_role: string | null;
          patient_name: string | null;
          doctor_name: string | null;
        }[]>(
          'h.id',
          'h.from_status',
          'h.to_status',
          'h.reason',
          'h.metadata',
          'h.created_at',
          'u.role as user_role',
          'p.full_name as patient_name',
          'd.full_name as doctor_name',
        ),
      db('refunds')
        .where({ appointment_id: appointmentId })
        .orderBy('created_at', 'desc')
        .select<{
          id: string;
          payment_id: string;
          appointment_id: string;
          razorpay_refund_id: string | null;
          amount_paise: number;
          status: RefundStatus;
          reason: string;
          processed_at: Date | null;
          created_at: Date;
        }[]>(
          'id',
          'payment_id',
          'appointment_id',
          'razorpay_refund_id',
          'amount_paise',
          'status',
          'reason',
          'processed_at',
          'created_at',
        ),
    ]);

    const history: AppointmentAuditEntry[] = historyRows.map((h) => ({
      id: h.id,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      reason: h.reason,
      changedByRole: h.user_role ?? 'SYSTEM',
      changedByName: h.doctor_name ?? h.patient_name ?? (h.user_role ? 'Admin' : 'System'),
      metadata:
        typeof h.metadata === 'string'
          ? (JSON.parse(h.metadata) as Record<string, unknown>)
          : (h.metadata ?? {}),
      createdAt: new Date(h.created_at).toISOString(),
    }));

    const refunds: RefundSummary[] = refundRows.map((r) => ({
      id: r.id,
      paymentId: r.payment_id,
      appointmentId: r.appointment_id,
      razorpayRefundId: r.razorpay_refund_id,
      amountPaise: Number(r.amount_paise),
      status: r.status,
      reason: r.reason,
      processedAt: r.processed_at ? new Date(r.processed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));

    return {
      appointmentId: appt.id,
      bookingReference: appt.booking_reference,
      status: appt.status,
      history,
      refunds,
    };
  }

  async listAvailableSlotsForDoctor(doctorId: string): Promise<AvailableRescheduleSlot[]> {
    const rows = await db('appointment_slots')
      .select('id', 'slot_date', 'start_time_utc', 'end_time_utc')
      .where({ doctor_id: doctorId, status: 'AVAILABLE' })
      .andWhere('start_time_utc', '>', db.fn.now())
      .orderBy('start_time_utc', 'asc')
      .limit(50);

    return rows.map((row) => ({
      id: row.id as string,
      slotDate: new Date(row.slot_date as string | Date).toISOString().slice(0, 10),
      startTimeUtc: new Date(row.start_time_utc as Date).toISOString(),
      endTimeUtc: new Date(row.end_time_utc as Date).toISOString(),
    }));
  }

  async listAvailableSessionsForDoctor(
    doctorId: string,
    timezone = 'Asia/Kolkata',
    daysAhead = 30,
  ): Promise<AvailableRescheduleSession[]> {
    const now = new Date();
    const todayStr = getLocalDateString(now, timezone);
    const rules = await availabilityRepository.listByDoctor(doctorId);

    const sessions: AvailableRescheduleSession[] = [];
    for (let offset = 0; offset <= daysAhead; offset++) {
      const candidateDate = addDaysToDateString(todayStr, offset);
      const daySessions = buildSessionsForDateFromRules(rules, timezone, candidateDate, now);
      for (const s of daySessions) {
        sessions.push({
          availabilityId: s.availabilityId,
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
          startTimeUtc: s.startTimeUtc,
          endTimeUtc: s.endTimeUtc,
          label: s.label,
        });
      }
    }
    return sessions;
  }

  async listPayments(
    patientId: string,
    options: { page: number; limit: number },
  ): Promise<PaginatedResponse<PatientPaymentItem>> {
    const base = db('payments as p')
      .join('appointments as a', 'p.appointment_id', 'a.id')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .leftJoin('doctor_specializations as ds', function joinPrimarySpec() {
        this.on('ds.doctor_id', '=', 'd.id').andOnVal('ds.is_primary', '=', true);
      })
      .leftJoin('specializations as s', 'ds.specialization_id', 's.id')
      .where('p.patient_id', patientId);

    const countRow = await base.clone().count<{ total: string }>('p.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (options.page - 1) * options.limit;

    const rows = await base
      .clone()
      .select(
        'p.id',
        'p.appointment_id',
        'a.booking_reference',
        'd.full_name as doctor_name',
        's.name as specialization',
        'd.clinic_name',
        'a.appointment_date',
        'p.razorpay_order_id',
        'p.razorpay_payment_id',
        'p.amount_paise',
        'p.currency',
        'p.status',
        'p.method',
        'p.receipt_number',
        'p.captured_at',
        'p.created_at',
      )
      .orderBy('p.created_at', 'desc')
      .limit(options.limit)
      .offset(offset);

    const paymentIds = rows.map((r) => r.id as string);
    const refundMap = await loadRefundsByPaymentIds(paymentIds);

    const items: PatientPaymentItem[] = rows.map((row) => {
      const paymentRefunds = refundMap.get(row.id as string) ?? [];
      const refundSummary = summarizeRefundsForPayment(paymentRefunds);
      return {
        id: row.id as string,
        appointmentId: row.appointment_id as string,
        bookingReference: row.booking_reference as string,
        doctorName: row.doctor_name as string,
        specialization: (row.specialization as string | null) ?? null,
        clinicName: row.clinic_name as string,
        appointmentDate: new Date(row.appointment_date as Date | string).toISOString().slice(0, 10),
        razorpayOrderId: row.razorpay_order_id as string,
        razorpayPaymentId: (row.razorpay_payment_id as string | null) ?? null,
        amountPaise: Number(row.amount_paise),
        currency: row.currency as string,
        status: row.status as PaymentStatus,
        method: (row.method as string | null) ?? null,
        receiptNumber: (row.receipt_number as string | null) ?? null,
        capturedAt: row.captured_at ? new Date(row.captured_at as Date).toISOString() : null,
        createdAt: new Date(row.created_at as Date).toISOString(),
        refundedAmountPaise: refundSummary.refundedAmountPaise,
        refunds: paymentRefunds,
      };
    });

    return {
      items,
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.limit)),
      },
    };
  }

  async getReceiptData(patientId: string, paymentId: string): Promise<PatientReceiptData | null> {
    const row = await db('payments as p')
      .join('appointments as a', 'p.appointment_id', 'a.id')
      .join('patients as pat', 'p.patient_id', 'pat.id')
      .join('users as u', 'pat.user_id', 'u.id')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .leftJoin('doctor_specializations as ds', function joinPrimarySpec() {
        this.on('ds.doctor_id', '=', 'd.id').andOnVal('ds.is_primary', '=', true);
      })
      .leftJoin('specializations as s', 'ds.specialization_id', 's.id')
      .where({ 'p.id': paymentId, 'p.patient_id': patientId })
      .select(
        'p.id',
        'p.receipt_number',
        'p.captured_at',
        'p.created_at',
        'p.amount_paise',
        'p.currency',
        'p.status as payment_status',
        'p.method',
        'p.razorpay_order_id',
        'p.razorpay_payment_id',
        'a.booking_reference',
        'a.appointment_date',
        'a.scheduled_start_utc',
        'pat.full_name as patient_name',
        'u.email as patient_email',
        'd.full_name as doctor_name',
        's.name as specialization',
        'd.clinic_name',
        'd.clinic_address',
        'd.timezone',
      )
      .first();

    if (!row) return null;

    const refundMap = await loadRefundsByPaymentIds([paymentId]);

    return {
      receiptNumber: (row.receipt_number as string | null) ?? `RCP-${String(row.id).slice(0, 8).toUpperCase()}`,
      issuedAt: new Date((row.captured_at ?? row.created_at) as Date).toISOString(),
      bookingReference: row.booking_reference as string,
      patientName: row.patient_name as string,
      patientEmail: row.patient_email as string,
      doctorName: row.doctor_name as string,
      specialization: (row.specialization as string | null) ?? null,
      clinicName: row.clinic_name as string,
      clinicAddress: row.clinic_address as string,
      appointmentDate: new Date(row.appointment_date as Date | string).toISOString().slice(0, 10),
      scheduledStartUtc: new Date(row.scheduled_start_utc as Date).toISOString(),
      timezone: (row.timezone as string | null) ?? 'Asia/Kolkata',
      amountPaise: Number(row.amount_paise),
      currency: row.currency as string,
      paymentStatus: row.payment_status as PaymentStatus,
      paymentMethod: (row.method as string | null) ?? null,
      razorpayOrderId: row.razorpay_order_id as string,
      razorpayPaymentId: (row.razorpay_payment_id as string | null) ?? null,
      refunds: refundMap.get(paymentId) ?? [],
    };
  }
}

export const patientsRepository = new PatientsRepository();
