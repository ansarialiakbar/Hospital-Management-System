import type { Knex } from 'knex';
import type {
  AppointmentAuditDetail,
  AppointmentAuditEntry,
  AppointmentStatus,
  AvailableDateSummary,
  AvailableRescheduleSession,
  CatalogServiceItem,
  CreateDoctorServiceInput,
  DoctorAppointmentItem,
  DoctorAppointmentsQueryInput,
  DoctorApprovalStatus,
  DoctorCatalogData,
  DoctorDashboardOverview,
  DoctorFullProfile,
  DoctorProfile,
  DoctorQualificationInput,
  DoctorQualificationItem,
  DoctorServiceItem,
  DoctorSpecializationItem,
  PaginatedResponse,
  PaymentStatus,
  PublicDoctorDetail,
  PublicDoctorSummary,
  PublicDoctorsQueryInput,
  RefundStatus,
  RefundSummary,
  SpecializationItem,
  UpdateDoctorProfileSetupInput,
  UpdateDoctorServiceInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { addDaysToDateString, getLocalDateString } from '../../utils/timezone';
import { availabilityRepository } from '../availability/availability.repository';
import { buildSessionsForDateFromRules } from '../availability/availability.service';

export interface DoctorRecord {
  id: string;
  user_id: string;
  slug: string;
  full_name: string;
  profile_photo_url: string | null;
  registration_number: string;
  bio: string | null;
  expertise: string[];
  experience_years: number;
  consultation_fee_paise: number;
  consultation_duration_mins: number;
  languages_spoken: string[];
  clinic_name: string;
  clinic_address: string;
  city: string;
  state: string;
  postal_code: string | null;
  timezone: string;
  approval_status: DoctorApprovalStatus;
  approved_by: string | null;
  approved_at: Date | null;
  rejection_reason: string | null;
  is_accepting_bookings: boolean;
}

interface DoctorAppointmentRow {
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
  service_name: string | null;
  payment_status: PaymentStatus | null;
  patient_id: string;
  patient_name: string;
  patient_gender: string | null;
  patient_language: string;
}

export function mapDoctorToDto(row: DoctorRecord): DoctorProfile {
  return {
    id: row.id,
    userId: row.user_id,
    slug: row.slug,
    fullName: row.full_name,
    profilePhotoUrl: row.profile_photo_url,
    registrationNumber: row.registration_number,
    bio: row.bio,
    expertise: row.expertise ?? [],
    experienceYears: row.experience_years,
    consultationFeePaise: row.consultation_fee_paise,
    consultationDurationMins: row.consultation_duration_mins,
    languagesSpoken: row.languages_spoken ?? ['English'],
    clinicName: row.clinic_name,
    clinicAddress: row.clinic_address,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    timezone: row.timezone,
    approvalStatus: row.approval_status,
    approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
    rejectionReason: row.rejection_reason,
    isAcceptingBookings: row.is_accepting_bookings,
  };
}

function mapDoctorAppointmentRow(
  row: DoctorAppointmentRow,
  refundMap?: Map<string, { status: RefundStatus; amountPaise: number }>,
): DoctorAppointmentItem {
  const refundInfo = refundMap?.get(row.id);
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
    serviceName: row.service_name,
    paymentStatus: row.payment_status ?? null,
    refundStatus: refundInfo?.status ?? null,
    refundAmountPaise: refundInfo?.amountPaise ?? 0,
    patient: {
      id: row.patient_id,
      fullName: row.patient_name,
      gender: row.patient_gender,
      preferredLanguage: row.patient_language,
    },
  };
}

function getLocalDateIsoInTimezone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const ACTIVE_UPCOMING_STATUSES: AppointmentStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ARRIVED',
  'IN_CONSULTATION',
];

export class DoctorsRepository {
  async create(
    input: {
      userId: string;
      slug: string;
      fullName: string;
      registrationNumber: string;
      clinicName: string;
      clinicAddress: string;
      city: string;
      state: string;
      postalCode: string | null;
      consultationFeePaise: number;
      consultationDurationMins: number;
      experienceYears: number;
      bio: string | null;
      languagesSpoken: string[];
      timezone: string;
    },
    trx: Knex | Knex.Transaction = db,
  ): Promise<DoctorRecord> {
    const [created] = await trx<DoctorRecord>('doctors')
      .insert({
        user_id: input.userId,
        slug: input.slug,
        full_name: input.fullName,
        registration_number: input.registrationNumber,
        clinic_name: input.clinicName,
        clinic_address: input.clinicAddress,
        city: input.city,
        state: input.state,
        postal_code: input.postalCode,
        consultation_fee_paise: input.consultationFeePaise,
        consultation_duration_mins: input.consultationDurationMins,
        experience_years: input.experienceYears,
        bio: input.bio,
        languages_spoken: input.languagesSpoken,
        timezone: input.timezone,
        approval_status: 'PENDING',
      })
      .returning('*');

    if (!created) {
      throw new Error('Failed to create doctor profile');
    }
    return created;
  }

  async findByUserId(
    userId: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<DoctorRecord | undefined> {
    return trx<DoctorRecord>('doctors').where({ user_id: userId }).first();
  }

  async findById(id: string, trx: Knex | Knex.Transaction = db): Promise<DoctorRecord | undefined> {
    return trx<DoctorRecord>('doctors').where({ id }).first();
  }

  async findByRegistrationNumber(
    registrationNumber: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<DoctorRecord | undefined> {
    return trx<DoctorRecord>('doctors').where({ registration_number: registrationNumber }).first();
  }

  async updateByUserId(
    userId: string,
    input: UpdateDoctorProfileSetupInput,
  ): Promise<DoctorRecord> {
    const updates: Record<string, unknown> = {};
    if (input.fullName !== undefined) updates.full_name = input.fullName;
    if (input.profilePhotoUrl !== undefined) updates.profile_photo_url = input.profilePhotoUrl;
    if (input.bio !== undefined) updates.bio = input.bio;
    if (input.expertise !== undefined) updates.expertise = input.expertise;
    if (input.experienceYears !== undefined) updates.experience_years = input.experienceYears;
    if (input.consultationFeePaise !== undefined) {
      updates.consultation_fee_paise = input.consultationFeePaise;
    }
    if (input.consultationDurationMins !== undefined) {
      updates.consultation_duration_mins = input.consultationDurationMins;
    }
    if (input.languagesSpoken !== undefined) updates.languages_spoken = input.languagesSpoken;
    if (input.clinicName !== undefined) updates.clinic_name = input.clinicName;
    if (input.clinicAddress !== undefined) updates.clinic_address = input.clinicAddress;
    if (input.city !== undefined) updates.city = input.city;
    if (input.state !== undefined) updates.state = input.state;
    if (input.postalCode !== undefined) updates.postal_code = input.postalCode;
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.isAcceptingBookings !== undefined) {
      updates.is_accepting_bookings = input.isAcceptingBookings;
    }

    if (Object.keys(updates).length === 0) {
      const existing = await this.findByUserId(userId);
      if (!existing) throw new NotFoundError('Doctor profile not found');
      return existing;
    }

    const [updated] = await db<DoctorRecord>('doctors')
      .where({ user_id: userId })
      .update(updates)
      .returning('*');

    if (!updated) {
      throw new NotFoundError('Doctor profile not found');
    }
    return updated;
  }

  async getCatalogData(): Promise<DoctorCatalogData> {
    const [specializations, services] = await Promise.all([
      db('specializations')
        .where({ is_active: true })
        .select<SpecializationItem[]>('id', 'name', 'slug', 'description', 'icon')
        .orderBy('name', 'asc'),
      db('services_catalog')
        .where({ is_active: true })
        .select<CatalogServiceItem[]>('id', 'name', 'description')
        .orderBy('name', 'asc'),
    ]);
    return { specializations, services };
  }

  async listPublicSpecializations(options: { hasDoctors?: boolean } = {}): Promise<SpecializationItem[]> {
    const rows = await db('specializations as s')
      .where('s.is_active', true)
      .select<
        Array<{
          id: string;
          name: string;
          slug: string;
          description: string | null;
          icon: string | null;
          doctor_count: string | number;
        }>
      >(
        's.id',
        's.name',
        's.slug',
        's.description',
        's.icon',
        db.raw(
          `(
            SELECT COUNT(DISTINCT ds.doctor_id)
            FROM doctor_specializations ds
            INNER JOIN doctors d ON d.id = ds.doctor_id
            INNER JOIN users u ON u.id = d.user_id
            WHERE ds.specialization_id = s.id
              AND d.approval_status = 'APPROVED'
              AND u.is_active = true
          ) AS doctor_count`,
        ),
      )
      .orderBy('s.name', 'asc');

    const mapped: SpecializationItem[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      icon: row.icon,
      doctorCount: Number(row.doctor_count ?? 0),
    }));

    return options.hasDoctors ? mapped.filter((item) => (item.doctorCount ?? 0) > 0) : mapped;
  }

  async listQualifications(doctorId: string): Promise<DoctorQualificationItem[]> {
    const rows = await db('doctor_qualifications')
      .where({ doctor_id: doctorId })
      .select('id', 'doctor_id', 'degree', 'institution', 'year_completed')
      .orderBy('year_completed', 'desc');

    return rows.map((row) => ({
      id: row.id as string,
      doctorId: row.doctor_id as string,
      degree: row.degree as string,
      institution: row.institution as string,
      yearCompleted: (row.year_completed as number | null) ?? null,
    }));
  }

  async addQualification(
    doctorId: string,
    input: DoctorQualificationInput,
  ): Promise<DoctorQualificationItem> {
    const [created] = await db('doctor_qualifications')
      .insert({
        doctor_id: doctorId,
        degree: input.degree,
        institution: input.institution,
        year_completed: input.yearCompleted ?? null,
      })
      .returning(['id', 'doctor_id', 'degree', 'institution', 'year_completed']);

    if (!created) {
      throw new Error('Failed to create qualification');
    }

    return {
      id: created.id as string,
      doctorId: created.doctor_id as string,
      degree: created.degree as string,
      institution: created.institution as string,
      yearCompleted: (created.year_completed as number | null) ?? null,
    };
  }

  async deleteQualification(doctorId: string, qualificationId: string): Promise<boolean> {
    const deleted = await db('doctor_qualifications')
      .where({ id: qualificationId, doctor_id: doctorId })
      .delete();
    return deleted > 0;
  }

  async listSpecializations(doctorId: string): Promise<DoctorSpecializationItem[]> {
    const rows = await db('doctor_specializations as ds')
      .join('specializations as s', 'ds.specialization_id', 's.id')
      .where('ds.doctor_id', doctorId)
      .select('s.id as specialization_id', 's.name', 's.slug', 'ds.is_primary')
      .orderBy('ds.is_primary', 'desc')
      .orderBy('s.name', 'asc');

    return rows.map((row) => ({
      specializationId: row.specialization_id as string,
      name: row.name as string,
      slug: row.slug as string,
      isPrimary: Boolean(row.is_primary),
    }));
  }

  async syncSpecializations(
    doctorId: string,
    primarySpecializationId: string,
    secondarySpecializationIds: string[],
  ): Promise<DoctorSpecializationItem[]> {
    const uniqueIds = Array.from(
      new Set([primarySpecializationId, ...secondarySpecializationIds]),
    );

    await db.transaction(async (trx) => {
      const validRows = await trx('specializations')
        .whereIn('id', uniqueIds)
        .andWhere({ is_active: true })
        .select<{ id: string }[]>('id');

      if (validRows.length !== uniqueIds.length) {
        throw new BadRequestError(
          'One or more selected specializations are invalid or inactive',
          'INVALID_SPECIALIZATION',
        );
      }

      await trx('doctor_specializations').where({ doctor_id: doctorId }).delete();

      await trx('doctor_specializations').insert(
        uniqueIds.map((specId) => ({
          doctor_id: doctorId,
          specialization_id: specId,
          is_primary: specId === primarySpecializationId,
        })),
      );
    });

    return this.listSpecializations(doctorId);
  }

  async listServices(
    doctorId: string,
    activeOnly = false,
  ): Promise<DoctorServiceItem[]> {
    const query = db('doctor_services')
      .where({ doctor_id: doctorId })
      .select('id', 'doctor_id', 'catalog_service_id', 'name', 'description', 'duration_mins', 'fee_paise', 'is_active')
      .orderBy('created_at', 'asc');

    if (activeOnly) {
      query.andWhere({ is_active: true });
    }

    const rows = await query;
    return rows.map((row) => ({
      id: row.id as string,
      doctorId: row.doctor_id as string,
      catalogServiceId: (row.catalog_service_id as string | null) ?? null,
      name: row.name as string,
      description: (row.description as string | null) ?? null,
      durationMins: (row.duration_mins as number | null) ?? null,
      feePaise: (row.fee_paise as number | null) ?? null,
      isActive: Boolean(row.is_active),
    }));
  }

  async createService(
    doctorId: string,
    input: CreateDoctorServiceInput,
  ): Promise<DoctorServiceItem> {
    if (input.catalogServiceId) {
      const cat = await db('services_catalog')
        .where({ id: input.catalogServiceId, is_active: true })
        .first();
      if (!cat) {
        throw new BadRequestError('Referenced catalog service does not exist', 'INVALID_SERVICE');
      }
    }

    const duplicate = await db('doctor_services')
      .where({ doctor_id: doctorId })
      .whereRaw('LOWER(name) = LOWER(?)', [input.name])
      .first();
    if (duplicate) {
      throw new ConflictError('You already offer a service with this name', 'SERVICE_EXISTS');
    }

    const [created] = await db('doctor_services')
      .insert({
        doctor_id: doctorId,
        catalog_service_id: input.catalogServiceId ?? null,
        name: input.name,
        description: input.description ?? null,
        duration_mins: input.durationMins ?? null,
        fee_paise: input.feePaise ?? null,
        is_active: input.isActive,
      })
      .returning(['id', 'doctor_id', 'catalog_service_id', 'name', 'description', 'duration_mins', 'fee_paise', 'is_active']);

    if (!created) {
      throw new Error('Failed to create service');
    }

    return {
      id: created.id as string,
      doctorId: created.doctor_id as string,
      catalogServiceId: (created.catalog_service_id as string | null) ?? null,
      name: created.name as string,
      description: (created.description as string | null) ?? null,
      durationMins: (created.duration_mins as number | null) ?? null,
      feePaise: (created.fee_paise as number | null) ?? null,
      isActive: Boolean(created.is_active),
    };
  }

  async updateService(
    doctorId: string,
    serviceId: string,
    input: UpdateDoctorServiceInput,
  ): Promise<DoctorServiceItem | null> {
    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.description !== undefined) updates.description = input.description;
    if (input.durationMins !== undefined) updates.duration_mins = input.durationMins;
    if (input.feePaise !== undefined) updates.fee_paise = input.feePaise;
    if (input.isActive !== undefined) updates.is_active = input.isActive;

    const query = db('doctor_services').where({ id: serviceId, doctor_id: doctorId });
    const row =
      Object.keys(updates).length > 0
        ? (await query.update(updates).returning('*'))[0]
        : await query.first();

    if (!row) return null;

    return {
      id: row.id as string,
      doctorId: row.doctor_id as string,
      catalogServiceId: (row.catalog_service_id as string | null) ?? null,
      name: row.name as string,
      description: (row.description as string | null) ?? null,
      durationMins: (row.duration_mins as number | null) ?? null,
      feePaise: (row.fee_paise as number | null) ?? null,
      isActive: Boolean(row.is_active),
    };
  }

  async deleteService(doctorId: string, serviceId: string): Promise<boolean> {
    const deleted = await db('doctor_services')
      .where({ id: serviceId, doctor_id: doctorId })
      .delete();
    return deleted > 0;
  }

  async getFullProfileByDoctorRecord(doctor: DoctorRecord): Promise<DoctorFullProfile> {
    const [qualifications, specializations, services] = await Promise.all([
      this.listQualifications(doctor.id),
      this.listSpecializations(doctor.id),
      this.listServices(doctor.id),
    ]);

    return {
      ...mapDoctorToDto(doctor),
      qualifications,
      specializations,
      services,
    };
  }

  private baseDoctorAppointmentsQuery(doctorId: string) {
    return db('appointments as a')
      .join('patients as pat', 'a.patient_id', 'pat.id')
      .leftJoin('doctor_services as ds', 'a.service_id', 'ds.id')
      .leftJoin('payments as p', function joinDoctorApptPayment() {
        this.on('p.appointment_id', '=', 'a.id').andOnIn('p.status', [
          'CREATED',
          'AUTHORIZED',
          'CAPTURED',
          'REFUND_PENDING',
          'PARTIALLY_REFUNDED',
          'REFUNDED',
        ]);
      })
      .where('a.doctor_id', doctorId)
      .select<DoctorAppointmentRow[]>(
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
        'ds.name as service_name',
        'p.status as payment_status',
        'pat.id as patient_id',
        'pat.full_name as patient_name',
        'pat.gender as patient_gender',
        'pat.preferred_language as patient_language',
      );
  }

  private async loadDoctorAppointmentRefundSummaryMap(
    appointmentIds: string[],
  ): Promise<Map<string, { status: RefundStatus; amountPaise: number }>> {
    const map = new Map<string, { status: RefundStatus; amountPaise: number }>();
    if (appointmentIds.length === 0) return map;

    const rows = await db('refunds')
      .whereIn('appointment_id', appointmentIds)
      .orderBy('created_at', 'desc')
      .select<{ appointment_id: string; status: RefundStatus; amount_paise: number }[]>(
        'appointment_id',
        'status',
        'amount_paise',
      );

    for (const row of rows) {
      const existing = map.get(row.appointment_id);
      if (!existing) {
        map.set(row.appointment_id, {
          status: row.status,
          amountPaise:
            row.status === 'INITIATED' || row.status === 'PROCESSED' ? Number(row.amount_paise) : 0,
        });
      } else if (row.status === 'INITIATED' || row.status === 'PROCESSED') {
        existing.amountPaise += Number(row.amount_paise);
      }
    }
    return map;
  }

  async findDoctorAppointmentById(
    doctorId: string,
    appointmentId: string,
  ): Promise<DoctorAppointmentItem | null> {
    const row = await this.baseDoctorAppointmentsQuery(doctorId)
      .where('a.id', appointmentId)
      .first();
    if (!row) return null;
    const refundMap = await this.loadDoctorAppointmentRefundSummaryMap([row.id]);
    return mapDoctorAppointmentRow(row, refundMap);
  }

  async listAvailableRescheduleSessions(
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

  async getAppointmentAuditDetail(
    doctorId: string,
    appointmentId: string,
  ): Promise<AppointmentAuditDetail | null> {
    const appt = await db('appointments')
      .where({ id: appointmentId, doctor_id: doctorId })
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

  async listDoctorAppointments(
    doctorId: string,
    timezone: string,
    options: DoctorAppointmentsQueryInput,
  ): Promise<PaginatedResponse<DoctorAppointmentItem>> {
    const localToday = getLocalDateIsoInTimezone(timezone);
    const query = this.baseDoctorAppointmentsQuery(doctorId);
    const countQuery = db('appointments as a').where('a.doctor_id', doctorId);

    if (options.scope === 'today') {
      query
        .where('a.appointment_date', localToday)
        .whereNotIn('a.status', ['EXPIRED', 'RESCHEDULED'])
        .orderBy('a.scheduled_start_utc', 'asc');
      countQuery
        .where('a.appointment_date', localToday)
        .whereNotIn('a.status', ['EXPIRED', 'RESCHEDULED']);
    } else if (options.scope === 'upcoming') {
      query
        .whereIn('a.status', ACTIVE_UPCOMING_STATUSES)
        .andWhere('a.scheduled_start_utc', '>=', db.fn.now())
        .orderBy('a.scheduled_start_utc', 'asc');
      countQuery
        .whereIn('a.status', ACTIVE_UPCOMING_STATUSES)
        .andWhere('a.scheduled_start_utc', '>=', db.fn.now());
    } else if (options.scope === 'history') {
      query
        .where(function historyFilter() {
          this.whereNotIn('a.status', ACTIVE_UPCOMING_STATUSES).orWhere(
            'a.scheduled_start_utc',
            '<',
            db.fn.now(),
          );
        })
        .orderBy('a.scheduled_start_utc', 'desc');
      countQuery.where(function historyCountFilter() {
        this.whereNotIn('a.status', ACTIVE_UPCOMING_STATUSES).orWhere(
          'a.scheduled_start_utc',
          '<',
          db.fn.now(),
        );
      });
    } else {
      query.orderBy('a.scheduled_start_utc', 'desc');
    }

    const countRow = await countQuery.count<{ total: string }>('a.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (options.page - 1) * options.limit;
    const rows = await query.limit(options.limit).offset(offset);
    const refundMap = await this.loadDoctorAppointmentRefundSummaryMap(rows.map((r) => r.id));

    return {
      items: rows.map((row) => mapDoctorAppointmentRow(row, refundMap)),
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.limit)),
      },
    };
  }

  async getDashboardOverview(doctor: DoctorRecord): Promise<DoctorDashboardOverview> {
    const localToday = getLocalDateIsoInTimezone(doctor.timezone);

    const [fullProfile, statsRow, earningsRow, todayList, upcomingList] = await Promise.all([
      this.getFullProfileByDoctorRecord(doctor),
      db('appointments')
        .where({ doctor_id: doctor.id })
        .select(
          db.raw(
            `COUNT(*) FILTER (WHERE appointment_date = ? AND status NOT IN ('EXPIRED', 'RESCHEDULED', 'CANCELLED_BY_PATIENT', 'CANCELLED_BY_DOCTOR')) AS today_count`,
            [localToday],
          ),
          db.raw(
            `COUNT(*) FILTER (WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED', 'ARRIVED', 'IN_CONSULTATION') AND scheduled_start_utc >= NOW()) AS upcoming_count`,
          ),
          db.raw(`COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed_count`),
        )
        .first<{ today_count: string; upcoming_count: string; completed_count: string }>(),
      db('payments as p')
        .join('appointments as a', 'p.appointment_id', 'a.id')
        .where('a.doctor_id', doctor.id)
        .where('p.status', 'CAPTURED')
        .sum<{ total_earned: string | null }>('p.amount_paise as total_earned')
        .first(),
      this.listDoctorAppointments(doctor.id, doctor.timezone, {
        scope: 'today',
        page: 1,
        limit: 10,
      }),
      this.listDoctorAppointments(doctor.id, doctor.timezone, {
        scope: 'upcoming',
        page: 1,
        limit: 5,
      }),
    ]);

    return {
      doctor: fullProfile,
      stats: {
        todayAppointments: Number(statsRow?.today_count ?? 0),
        upcomingAppointments: Number(statsRow?.upcoming_count ?? 0),
        completedAppointments: Number(statsRow?.completed_count ?? 0),
        totalEarnedPaise: Number(earningsRow?.total_earned ?? 0),
      },
      todaySchedule: todayList.items,
      upcomingAppointments: upcomingList.items,
    };
  }

  async listPublicLocations(): Promise<Array<{ city: string; state: string }>> {
    const rows = await db('doctors as d')
      .join('users as u', 'd.user_id', 'u.id')
      .where({ 'd.approval_status': 'APPROVED', 'u.is_active': true })
      .distinct('d.city', 'd.state')
      .orderBy('d.city', 'asc');
    return rows.map((r) => ({ city: r.city as string, state: r.state as string }));
  }

  async getAvailableDatesForDoctor(
    doctorId: string,
    isAcceptingBookings: boolean,
    daysAhead = 30,
    timezone = 'Asia/Kolkata',
  ): Promise<AvailableDateSummary[]> {
    if (!isAcceptingBookings) return [];

    const now = new Date();
    const todayStr = getLocalDateString(now, timezone);
    const rules = await availabilityRepository.listByDoctor(doctorId);

    const dateSessionCountMap = new Map<string, number>();
    for (let offset = 0; offset <= daysAhead; offset++) {
      const candidateDate = addDaysToDateString(todayStr, offset);
      const sessions = buildSessionsForDateFromRules(rules, timezone, candidateDate, now);
      if (sessions.length > 0) {
        dateSessionCountMap.set(candidateDate, sessions.length);
      }
    }

    const slotRows = await db('appointment_slots as sl')
      .where('sl.doctor_id', doctorId)
      .andWhere('sl.status', 'AVAILABLE')
      .andWhere('sl.start_time_utc', '>', db.fn.now())
      .andWhere('sl.slot_date', '<=', db.raw(`CURRENT_DATE + (? * INTERVAL '1 day')`, [daysAhead]))
      .whereNotExists(function excludeBlockedDays() {
        this.select(db.raw('1'))
          .from('doctor_availability as da')
          .whereRaw('da.doctor_id = sl.doctor_id')
          .andWhere('da.is_active', true)
          .whereIn('da.schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
          .whereRaw('da.specific_date = sl.slot_date');
      })
      .groupBy('sl.slot_date')
      .select<{ slot_date: Date | string; available_count: string }[]>(
        'sl.slot_date',
        db.raw('COUNT(sl.id) as available_count'),
      )
      .orderBy('sl.slot_date', 'asc');

    for (const r of slotRows) {
      const d =
        r.slot_date instanceof Date
          ? r.slot_date.toISOString().slice(0, 10)
          : String(r.slot_date).slice(0, 10);
      if (!dateSessionCountMap.has(d)) {
        dateSessionCountMap.set(d, Number(r.available_count));
      }
    }

    return Array.from(dateSessionCountMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, availableCount]) => ({ date, availableCount }));
  }

  async listPublicDoctors(
    queryInput: PublicDoctorsQueryInput,
  ): Promise<PaginatedResponse<PublicDoctorSummary>> {
    const baseQuery = db('doctors as d')
      .where('d.approval_status', 'APPROVED')
      .join('users as u', 'd.user_id', 'u.id')
      .andWhere('u.is_active', true);

    if (queryInput.q) {
      const pattern = `%${queryInput.q}%`;
      baseQuery.andWhere(function searchFilter() {
        this.whereILike('d.full_name', pattern)
          .orWhereILike('d.clinic_name', pattern)
          .orWhereILike('d.city', pattern)
          .orWhereRaw(`array_to_string(d.expertise, ' ') ILIKE ?`, [pattern]);
      });
    }

    if (queryInput.city) {
      baseQuery.andWhereRaw('LOWER(d.city) = LOWER(?)', [queryInput.city]);
    }

    if (queryInput.location) {
      const locPattern = `%${queryInput.location}%`;
      baseQuery.andWhere(function locFilter() {
        this.whereILike('d.city', locPattern)
          .orWhereILike('d.state', locPattern)
          .orWhereILike('d.clinic_address', locPattern)
          .orWhereILike('d.clinic_name', locPattern);
      });
    }

    if (queryInput.minFeePaise !== undefined) {
      baseQuery.andWhere('d.consultation_fee_paise', '>=', queryInput.minFeePaise);
    }

    if (queryInput.maxFeePaise !== undefined) {
      baseQuery.andWhere('d.consultation_fee_paise', '<=', queryInput.maxFeePaise);
    }

    if (queryInput.specialization) {
      baseQuery.whereExists(function specFilter() {
        this.select(db.raw('1'))
          .from('doctor_specializations as ds')
          .join('specializations as s', 'ds.specialization_id', 's.id')
          .whereRaw('ds.doctor_id = d.id')
          .andWhere(function matchSpec() {
            this.where('s.slug', queryInput.specialization!).orWhereILike(
              's.name',
              `%${queryInput.specialization!}%`,
            );
          });
      });
    }

    if (queryInput.availability || queryInput.availableDate) {
      baseQuery.andWhere('d.is_accepting_bookings', true);
      baseQuery.whereExists(function availFilter() {
        this.select(db.raw('1'))
          .from('appointment_slots as sl')
          .whereRaw('sl.doctor_id = d.id')
          .andWhere('sl.status', 'AVAILABLE')
          .andWhere('sl.start_time_utc', '>', db.fn.now())
          .whereNotExists(function excludeBlocked() {
            this.select(db.raw('1'))
              .from('doctor_availability as da')
              .whereRaw('da.doctor_id = sl.doctor_id')
              .andWhere('da.is_active', true)
              .whereIn('da.schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
              .whereRaw('da.specific_date = sl.slot_date');
          });

        if (queryInput.availableDate) {
          this.andWhere('sl.slot_date', queryInput.availableDate);
        } else if (queryInput.availability === 'today') {
          this.andWhereRaw(
            `sl.slot_date = (NOW() AT TIME ZONE COALESCE(d.timezone, 'Asia/Kolkata'))::date`,
          );
        } else if (queryInput.availability === 'next_3_days') {
          this.andWhereRaw(
            `sl.slot_date BETWEEN (NOW() AT TIME ZONE COALESCE(d.timezone, 'Asia/Kolkata'))::date AND ((NOW() AT TIME ZONE COALESCE(d.timezone, 'Asia/Kolkata'))::date + 2)`,
          );
        } else if (queryInput.availability === 'next_7_days') {
          this.andWhereRaw(
            `sl.slot_date BETWEEN (NOW() AT TIME ZONE COALESCE(d.timezone, 'Asia/Kolkata'))::date AND ((NOW() AT TIME ZONE COALESCE(d.timezone, 'Asia/Kolkata'))::date + 6)`,
          );
        }
      });
    }

    const countRow = await baseQuery.clone().count<{ total: string }>('d.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (queryInput.page - 1) * queryInput.limit;

    const listQuery = baseQuery.clone().select<DoctorRecord[]>('d.*');

    switch (queryInput.sort) {
      case 'fee_asc':
        listQuery.orderBy('d.consultation_fee_paise', 'asc').orderBy('d.experience_years', 'desc');
        break;
      case 'fee_desc':
        listQuery.orderBy('d.consultation_fee_paise', 'desc').orderBy('d.experience_years', 'desc');
        break;
      case 'next_available':
        listQuery
          .orderByRaw(
            `CASE WHEN d.is_accepting_bookings = false THEN NULL ELSE (
              SELECT MIN(sl.start_time_utc)
              FROM appointment_slots sl
              WHERE sl.doctor_id = d.id
                AND sl.status = 'AVAILABLE'
                AND sl.start_time_utc > NOW()
                AND NOT EXISTS (
                  SELECT 1 FROM doctor_availability da
                  WHERE da.doctor_id = sl.doctor_id
                    AND da.is_active = true
                    AND da.schedule_type IN ('BLOCKED_DATE', 'HOLIDAY')
                    AND da.specific_date = sl.slot_date
                )
            ) END ASC NULLS LAST`,
          )
          .orderBy('d.experience_years', 'desc');
        break;
      default:
        listQuery.orderBy('d.experience_years', 'desc').orderBy('d.full_name', 'asc');
        break;
    }

    const doctors = await listQuery.limit(queryInput.limit).offset(offset);

    if (doctors.length === 0) {
      return {
        items: [],
        pagination: {
          page: queryInput.page,
          limit: queryInput.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
        },
      };
    }

    const doctorIds = doctors.map((d) => d.id);
    const [specRows, slotSummaryRows] = await Promise.all([
      db('doctor_specializations as ds')
        .join('specializations as s', 'ds.specialization_id', 's.id')
        .whereIn('ds.doctor_id', doctorIds)
        .select<{ doctor_id: string; name: string; is_primary: boolean }[]>(
          'ds.doctor_id',
          's.name',
          'ds.is_primary',
        )
        .orderBy('ds.is_primary', 'desc'),
      db('appointment_slots as sl')
        .whereIn('sl.doctor_id', doctorIds)
        .andWhere('sl.status', 'AVAILABLE')
        .andWhere('sl.start_time_utc', '>', db.fn.now())
        .whereNotExists(function excludeBlocked() {
          this.select(db.raw('1'))
            .from('doctor_availability as da')
            .whereRaw('da.doctor_id = sl.doctor_id')
            .andWhere('da.is_active', true)
            .whereIn('da.schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
            .whereRaw('da.specific_date = sl.slot_date');
        })
        .groupBy('sl.doctor_id')
        .select<{ doctor_id: string; next_slot: Date | null; count_7d: string }[]>(
          'sl.doctor_id',
          db.raw('MIN(sl.start_time_utc) as next_slot'),
          db.raw(
            `COUNT(*) FILTER (WHERE sl.start_time_utc <= NOW() + INTERVAL '7 days') as count_7d`,
          ),
        ),
    ]);

    const specMap = new Map<string, { primary: string | null; all: string[] }>();
    for (const row of specRows) {
      const entry = specMap.get(row.doctor_id) ?? { primary: null, all: [] };
      if (row.is_primary) {
        entry.primary = row.name;
      }
      entry.all.push(row.name);
      specMap.set(row.doctor_id, entry);
    }

    const slotMap = new Map<string, { nextSlot: string | null; count7d: number }>();
    for (const row of slotSummaryRows) {
      slotMap.set(row.doctor_id, {
        nextSlot: row.next_slot ? new Date(row.next_slot).toISOString() : null,
        count7d: Number(row.count_7d ?? 0),
      });
    }

    const items: PublicDoctorSummary[] = doctors.map((doc) => {
      const specs = specMap.get(doc.id);
      const avail = doc.is_accepting_bookings ? slotMap.get(doc.id) : undefined;
      return {
        id: doc.id,
        slug: doc.slug,
        fullName: doc.full_name,
        profilePhotoUrl: doc.profile_photo_url,
        primarySpecialization: specs?.primary ?? specs?.all[0] ?? null,
        specializations: specs?.all ?? [],
        experienceYears: doc.experience_years,
        consultationFeePaise: doc.consultation_fee_paise,
        consultationDurationMins: doc.consultation_duration_mins,
        languagesSpoken: doc.languages_spoken ?? ['English'],
        clinicName: doc.clinic_name,
        city: doc.city,
        state: doc.state,
        isAcceptingBookings: doc.is_accepting_bookings,
        nextAvailableSlotUtc: avail?.nextSlot ?? null,
        availableSlotsNext7Days: avail?.count7d ?? 0,
      };
    });

    return {
      items,
      pagination: {
        page: queryInput.page,
        limit: queryInput.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
      },
    };
  }

  async getPublicDoctorBySlug(slug: string): Promise<PublicDoctorDetail | null> {
    const doctor = await db('doctors as d')
      .join('users as u', 'd.user_id', 'u.id')
      .where({ 'd.slug': slug, 'd.approval_status': 'APPROVED', 'u.is_active': true })
      .select<DoctorRecord>('d.*')
      .first();

    if (!doctor) return null;

    const [qualifications, specializations, services, availableDates, nextSlotRow] = await Promise.all([
      this.listQualifications(doctor.id),
      this.listSpecializations(doctor.id),
      this.listServices(doctor.id, true),
      this.getAvailableDatesForDoctor(
        doctor.id,
        doctor.is_accepting_bookings,
        30,
        doctor.timezone || 'Asia/Kolkata',
      ),
      doctor.is_accepting_bookings
        ? db('appointment_slots as sl')
            .where('sl.doctor_id', doctor.id)
            .andWhere('sl.status', 'AVAILABLE')
            .andWhere('sl.start_time_utc', '>', db.fn.now())
            .whereNotExists(function excludeBlocked() {
              this.select(db.raw('1'))
                .from('doctor_availability as da')
                .whereRaw('da.doctor_id = sl.doctor_id')
                .andWhere('da.is_active', true)
                .whereIn('da.schedule_type', ['BLOCKED_DATE', 'HOLIDAY'])
                .whereRaw('da.specific_date = sl.slot_date');
            })
            .select(
              db.raw('MIN(sl.start_time_utc) as next_slot'),
              db.raw(
                `COUNT(*) FILTER (WHERE sl.start_time_utc <= NOW() + INTERVAL '7 days') as count_7d`,
              ),
            )
            .first<{ next_slot: Date | null; count_7d: string }>()
        : Promise.resolve(undefined),
    ]);

    const primary = specializations.find((s) => s.isPrimary)?.name ?? specializations[0]?.name ?? null;

    return {
      id: doctor.id,
      slug: doctor.slug,
      fullName: doctor.full_name,
      profilePhotoUrl: doctor.profile_photo_url,
      primarySpecialization: primary,
      specializations: specializations.map((s) => s.name),
      experienceYears: doctor.experience_years,
      consultationFeePaise: doctor.consultation_fee_paise,
      consultationDurationMins: doctor.consultation_duration_mins,
      languagesSpoken: doctor.languages_spoken ?? ['English'],
      clinicName: doctor.clinic_name,
      city: doctor.city,
      state: doctor.state,
      isAcceptingBookings: doctor.is_accepting_bookings,
      nextAvailableSlotUtc: nextSlotRow?.next_slot
        ? new Date(nextSlotRow.next_slot).toISOString()
        : null,
      availableSlotsNext7Days: Number(nextSlotRow?.count_7d ?? 0),
      bio: doctor.bio,
      expertise: doctor.expertise ?? [],
      clinicAddress: doctor.clinic_address,
      postalCode: doctor.postal_code,
      timezone: doctor.timezone,
      qualifications,
      services,
      availableDates,
    };
  }
}

export const doctorsRepository = new DoctorsRepository();
