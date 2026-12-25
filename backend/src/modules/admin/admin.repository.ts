import type {
  AdminAppointmentItem,
  AdminAppointmentsQueryInput,
  AdminAuditLogItem,
  AdminCatalogServiceItem,
  AdminClinicItem,
  AdminDashboardStats,
  AdminDoctorItem,
  AdminIssueItem,
  AdminIssuesQueryInput,
  AdminListQueryInput,
  AdminPatientItem,
  AdminPaymentsQueryInput,
  AdminPaymentTransactionItem,
  AdminRefundItem,
  AdminRefundsQueryInput,
  AdminSpecializationItem,
  AppointmentStatus,
  DoctorApprovalStatus,
  IssueStatus,
  PaginatedResponse,
  PaymentStatus,
  PublicContactSettings,
  RefundStatus,
  RefundSummary,
  UserRole,
} from '@hms/shared';
import { db } from '../../config/db';
import { mapDoctorToDto, type DoctorRecord } from '../doctors/doctors.repository';

function toLikePattern(q: string): string {
  return `%${q.trim().replace(/[%_]/g, '\\$&')}%`;
}

export class AdminRepository {
  async getDashboardStats(): Promise<AdminDashboardStats> {
    const todayIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const [
      patientStats,
      doctorStats,
      catalogStats,
      apptStats,
      paymentStats,
      refundStats,
      issueStats,
    ] = await Promise.all([
      db('patients as p')
        .join('users as u', 'p.user_id', 'u.id')
        .select(
          db.raw('COUNT(*)::int AS total_patients'),
          db.raw('COUNT(*) FILTER (WHERE u.is_active = true)::int AS active_patients'),
        )
        .first<{ total_patients: number; active_patients: number }>(),
      db('doctors')
        .select(
          db.raw('COUNT(*)::int AS total_doctors'),
          db.raw(`COUNT(*) FILTER (WHERE approval_status = 'APPROVED')::int AS approved_doctors`),
          db.raw(`COUNT(*) FILTER (WHERE approval_status = 'PENDING')::int AS pending_doctors`),
        )
        .first<{ total_doctors: number; approved_doctors: number; pending_doctors: number }>(),
      Promise.all([
        db('clinics').count<{ total: string }>('id as total').first(),
        db('specializations').count<{ total: string }>('id as total').first(),
        db('services_catalog').count<{ total: string }>('id as total').first(),
      ]),
      db('appointments')
        .select(
          db.raw('COUNT(*)::int AS total_appointments'),
          db.raw(
            `COUNT(*) FILTER (WHERE appointment_date = ? AND status NOT IN ('EXPIRED', 'RESCHEDULED'))::int AS today_appointments`,
            [todayIso],
          ),
          db.raw(
            `COUNT(*) FILTER (WHERE status IN ('CONFIRMED', 'ARRIVED', 'IN_CONSULTATION'))::int AS confirmed_appointments`,
          ),
          db.raw(
            `COUNT(*) FILTER (WHERE status IN ('CANCELLED_BY_PATIENT', 'CANCELLED_BY_DOCTOR'))::int AS cancelled_appointments`,
          ),
        )
        .first<{
          total_appointments: number;
          today_appointments: number;
          confirmed_appointments: number;
          cancelled_appointments: number;
        }>(),
      db('payments')
        .whereIn('status', ['CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED'])
        .sum<{ total_revenue: string | null }>('amount_paise as total_revenue')
        .first(),
      db('refunds')
        .select(
          db.raw(
            `COALESCE(SUM(amount_paise) FILTER (WHERE status = 'PROCESSED'), 0)::bigint AS refunded_total`,
          ),
          db.raw(`COUNT(*) FILTER (WHERE status = 'INITIATED')::int AS pending_refunds_count`),
        )
        .first<{ refunded_total: string; pending_refunds_count: number }>(),
      db('reported_issues')
        .whereIn('status', ['OPEN', 'IN_PROGRESS'])
        .count<{ total: string }>('id as total')
        .first(),
    ]);

    return {
      totalPatients: Number(patientStats?.total_patients ?? 0),
      activePatients: Number(patientStats?.active_patients ?? 0),
      totalDoctors: Number(doctorStats?.total_doctors ?? 0),
      approvedDoctors: Number(doctorStats?.approved_doctors ?? 0),
      pendingDoctors: Number(doctorStats?.pending_doctors ?? 0),
      totalClinics: Number(catalogStats[0]?.total ?? 0),
      totalSpecializations: Number(catalogStats[1]?.total ?? 0),
      totalServices: Number(catalogStats[2]?.total ?? 0),
      totalAppointments: Number(apptStats?.total_appointments ?? 0),
      todayAppointments: Number(apptStats?.today_appointments ?? 0),
      confirmedAppointments: Number(apptStats?.confirmed_appointments ?? 0),
      cancelledAppointments: Number(apptStats?.cancelled_appointments ?? 0),
      totalRevenuePaise: Number(paymentStats?.total_revenue ?? 0),
      refundedTotalPaise: Number(refundStats?.refunded_total ?? 0),
      pendingRefundsCount: Number(refundStats?.pending_refunds_count ?? 0),
      openIssuesCount: Number(issueStats?.total ?? 0),
    };
  }

  async listDoctors(filters: {
    approvalStatus?: DoctorApprovalStatus;
    q?: string;
  }): Promise<AdminDoctorItem[]> {
    const query = db<
      DoctorRecord & {
        email: string;
        phone: string | null;
        is_active: boolean;
        primary_specialization: string | null;
        total_appointments: string;
      }
    >('doctors')
      .join('users', 'doctors.user_id', 'users.id')
      .leftJoin('doctor_specializations as ds', function joinPrimarySpec() {
        this.on('ds.doctor_id', '=', 'doctors.id').andOnVal('ds.is_primary', '=', true);
      })
      .leftJoin('specializations as s', 'ds.specialization_id', 's.id')
      .select(
        'doctors.*',
        'users.email',
        'users.phone',
        'users.is_active',
        's.name as primary_specialization',
        db.raw(
          `(SELECT COUNT(*) FROM appointments a WHERE a.doctor_id = doctors.id) AS total_appointments`,
        ),
      )
      .orderBy('doctors.created_at', 'desc');

    if (filters.approvalStatus) {
      query.where('doctors.approval_status', filters.approvalStatus);
    }

    if (filters.q && filters.q.trim()) {
      const pattern = toLikePattern(filters.q);
      query.where(function searchDocs() {
        this.whereILike('doctors.full_name', pattern)
          .orWhereILike('users.email', pattern)
          .orWhereILike('doctors.registration_number', pattern)
          .orWhereILike('doctors.clinic_name', pattern)
          .orWhereILike('doctors.city', pattern);
      });
    }

    const rows = await query;
    return rows.map((row) => ({
      ...mapDoctorToDto(row),
      email: row.email,
      phone: row.phone,
      userIsActive: row.is_active,
      primarySpecialization: row.primary_specialization ?? null,
      totalAppointments: Number(row.total_appointments ?? 0),
    }));
  }

  async listPatients(queryInput: AdminListQueryInput): Promise<PaginatedResponse<AdminPatientItem>> {
    const base = db('patients as p').join('users as u', 'p.user_id', 'u.id');

    if (queryInput.status === 'ACTIVE') {
      base.where('u.is_active', true);
    } else if (queryInput.status === 'INACTIVE') {
      base.where('u.is_active', false);
    }

    if (queryInput.q && queryInput.q.trim()) {
      const pattern = toLikePattern(queryInput.q);
      base.where(function searchPatients() {
        this.whereILike('p.full_name', pattern)
          .orWhereILike('u.email', pattern)
          .orWhereILike('u.phone', pattern)
          .orWhereILike('p.city', pattern);
      });
    }

    const countRow = await base.clone().count<{ total: string }>('p.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (queryInput.page - 1) * queryInput.limit;

    const rows = await base
      .clone()
      .select<{
        id: string;
        user_id: string;
        full_name: string;
        email: string;
        phone: string | null;
        is_active: boolean;
        gender: string | null;
        city: string | null;
        state: string | null;
        created_at: Date;
        total_appointments: string;
        total_paid_paise: string;
      }[]>(
        'p.id',
        'p.user_id',
        'p.full_name',
        'u.email',
        'u.phone',
        'u.is_active',
        'p.gender',
        'p.city',
        'p.state',
        'p.created_at',
        db.raw(
          `(SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id) AS total_appointments`,
        ),
        db.raw(
          `(SELECT COALESCE(SUM(pay.amount_paise), 0) FROM payments pay WHERE pay.patient_id = p.id AND pay.status IN ('CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')) AS total_paid_paise`,
        ),
      )
      .orderBy('p.created_at', 'desc')
      .limit(queryInput.limit)
      .offset(offset);

    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        fullName: row.full_name,
        email: row.email,
        phone: row.phone,
        isActive: row.is_active,
        gender: row.gender,
        city: row.city,
        state: row.state,
        totalAppointments: Number(row.total_appointments ?? 0),
        totalPaidPaise: Number(row.total_paid_paise ?? 0),
        createdAt: new Date(row.created_at).toISOString(),
      })),
      pagination: {
        page: queryInput.page,
        limit: queryInput.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
      },
    };
  }

  async listSpecializations(q?: string): Promise<AdminSpecializationItem[]> {
    const query = db('specializations as s')
      .select<{
        id: string;
        name: string;
        slug: string;
        description: string | null;
        icon: string | null;
        is_active: boolean;
        created_at: Date;
        doctor_count: string;
      }[]>(
        's.*',
        db.raw(
          `(SELECT COUNT(*) FROM doctor_specializations ds WHERE ds.specialization_id = s.id) AS doctor_count`,
        ),
      )
      .orderBy('s.name', 'asc');

    if (q && q.trim()) {
      const pattern = toLikePattern(q);
      query.whereILike('s.name', pattern);
    }

    const rows = await query;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      icon: row.icon,
      isActive: Boolean(row.is_active),
      doctorCount: Number(row.doctor_count ?? 0),
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async listServices(q?: string): Promise<AdminCatalogServiceItem[]> {
    const query = db('services_catalog as sc')
      .select<{
        id: string;
        name: string;
        description: string | null;
        is_active: boolean;
        created_at: Date;
        doctor_count: string;
      }[]>(
        'sc.*',
        db.raw(
          `(SELECT COUNT(*) FROM doctor_services dsvc WHERE dsvc.catalog_service_id = sc.id) AS doctor_count`,
        ),
      )
      .orderBy('sc.name', 'asc');

    if (q && q.trim()) {
      const pattern = toLikePattern(q);
      query.whereILike('sc.name', pattern);
    }

    const rows = await query;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      isActive: Boolean(row.is_active),
      doctorCount: Number(row.doctor_count ?? 0),
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async listClinics(q?: string): Promise<AdminClinicItem[]> {
    const query = db('clinics as c')
      .select<{
        id: string;
        name: string;
        address: string;
        city: string;
        state: string;
        postal_code: string | null;
        phone: string | null;
        is_active: boolean;
        created_at: Date;
        doctor_count: string;
      }[]>(
        'c.*',
        db.raw(`(SELECT COUNT(*) FROM doctors d WHERE d.clinic_id = c.id) AS doctor_count`),
      )
      .orderBy('c.name', 'asc');

    if (q && q.trim()) {
      const pattern = toLikePattern(q);
      query.where(function searchClinics() {
        this.whereILike('c.name', pattern)
          .orWhereILike('c.city', pattern)
          .orWhereILike('c.state', pattern);
      });
    }

    const rows = await query;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      address: row.address,
      city: row.city,
      state: row.state,
      postalCode: row.postal_code,
      phone: row.phone,
      isActive: Boolean(row.is_active),
      doctorCount: Number(row.doctor_count ?? 0),
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async listAppointments(
    queryInput: AdminAppointmentsQueryInput,
  ): Promise<PaginatedResponse<AdminAppointmentItem>> {
    const base = db('appointments as a')
      .join('patients as pat', 'a.patient_id', 'pat.id')
      .join('users as pu', 'pat.user_id', 'pu.id')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .leftJoin('payments as p', function joinLatestPayment() {
        this.on('p.appointment_id', '=', 'a.id').andOnIn('p.status', [
          'CREATED',
          'AUTHORIZED',
          'CAPTURED',
          'REFUND_PENDING',
          'PARTIALLY_REFUNDED',
          'REFUNDED',
        ]);
      });

    if (queryInput.status) {
      base.where('a.status', queryInput.status);
    }

    if (queryInput.q && queryInput.q.trim()) {
      const pattern = toLikePattern(queryInput.q);
      base.where(function searchAppts() {
        this.whereILike('a.booking_reference', pattern)
          .orWhereILike('pat.full_name', pattern)
          .orWhereILike('pu.email', pattern)
          .orWhereILike('d.full_name', pattern)
          .orWhereILike('d.clinic_name', pattern);
      });
    }

    const countRow = await base.clone().count<{ total: string }>('a.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (queryInput.page - 1) * queryInput.limit;

    const rows = await base
      .clone()
      .select<{
        id: string;
        booking_reference: string;
        appointment_date: Date | string;
        scheduled_start_utc: Date;
        scheduled_end_utc: Date;
        status: AppointmentStatus;
        queue_number: number | null;
        consultation_fee_paise: number;
        cancellation_reason: string | null;
        patient_name: string;
        patient_email: string;
        doctor_id: string;
        doctor_name: string;
        clinic_name: string;
        payment_id: string | null;
        payment_status: PaymentStatus | null;
        payment_amount_paise: number | null;
        created_at: Date;
      }[]>(
        'a.id',
        'a.booking_reference',
        'a.appointment_date',
        'a.scheduled_start_utc',
        'a.scheduled_end_utc',
        'a.status',
        'a.queue_number',
        'a.consultation_fee_paise',
        'a.cancellation_reason',
        'pat.full_name as patient_name',
        'pu.email as patient_email',
        'd.id as doctor_id',
        'd.full_name as doctor_name',
        'd.clinic_name',
        'p.id as payment_id',
        'p.status as payment_status',
        'p.amount_paise as payment_amount_paise',
        'a.created_at',
      )
      .orderBy('a.scheduled_start_utc', 'desc')
      .limit(queryInput.limit)
      .offset(offset);

    const apptIds = rows.map((r) => r.id);
    const refundMap = new Map<string, { status: RefundStatus; amountPaise: number }>();
    if (apptIds.length > 0) {
      const refundRows = await db('refunds')
        .whereIn('appointment_id', apptIds)
        .orderBy('created_at', 'desc')
        .select<{ appointment_id: string; status: RefundStatus; amount_paise: number }[]>(
          'appointment_id',
          'status',
          'amount_paise',
        );
      for (const r of refundRows) {
        const current = refundMap.get(r.appointment_id);
        const addAmt =
          r.status === 'INITIATED' || r.status === 'PROCESSED' ? Number(r.amount_paise) : 0;
        if (!current) {
          refundMap.set(r.appointment_id, { status: r.status, amountPaise: addAmt });
        } else {
          current.amountPaise += addAmt;
        }
      }
    }

    return {
      items: rows.map((row) => {
        const rInfo = refundMap.get(row.id);
        return {
          id: row.id,
          bookingReference: row.booking_reference,
          appointmentDate: new Date(row.appointment_date).toISOString().slice(0, 10),
          scheduledStartUtc: new Date(row.scheduled_start_utc).toISOString(),
          scheduledEndUtc: new Date(row.scheduled_end_utc).toISOString(),
          status: row.status,
          queueNumber: row.queue_number,
          consultationFeePaise: Number(row.consultation_fee_paise),
          cancellationReason: row.cancellation_reason,
          patientName: row.patient_name,
          patientEmail: row.patient_email,
          doctorId: row.doctor_id,
          doctorName: row.doctor_name,
          clinicName: row.clinic_name,
          paymentId: row.payment_id,
          paymentStatus: row.payment_status,
          paymentAmountPaise:
            row.payment_amount_paise !== null ? Number(row.payment_amount_paise) : null,
          refundStatus: rInfo?.status ?? null,
          refundedAmountPaise: rInfo?.amountPaise ?? 0,
          createdAt: new Date(row.created_at).toISOString(),
        };
      }),
      pagination: {
        page: queryInput.page,
        limit: queryInput.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
      },
    };
  }

  async listPayments(
    queryInput: AdminPaymentsQueryInput,
  ): Promise<PaginatedResponse<AdminPaymentTransactionItem>> {
    const base = db('payments as p')
      .join('appointments as a', 'p.appointment_id', 'a.id')
      .join('patients as pat', 'p.patient_id', 'pat.id')
      .join('users as pu', 'pat.user_id', 'pu.id')
      .join('doctors as d', 'a.doctor_id', 'd.id');

    if (queryInput.status) {
      base.where('p.status', queryInput.status);
    }

    if (queryInput.q && queryInput.q.trim()) {
      const pattern = toLikePattern(queryInput.q);
      base.where(function searchPayments() {
        this.whereILike('a.booking_reference', pattern)
          .orWhereILike('p.razorpay_order_id', pattern)
          .orWhereILike('p.razorpay_payment_id', pattern)
          .orWhereILike('p.receipt_number', pattern)
          .orWhereILike('pat.full_name', pattern)
          .orWhereILike('d.full_name', pattern);
      });
    }

    const countRow = await base.clone().count<{ total: string }>('p.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (queryInput.page - 1) * queryInput.limit;

    const rows = await base
      .clone()
      .select<{
        id: string;
        appointment_id: string;
        booking_reference: string;
        patient_name: string;
        patient_email: string;
        doctor_name: string;
        clinic_name: string;
        appointment_date: Date | string;
        razorpay_order_id: string;
        razorpay_payment_id: string | null;
        amount_paise: number;
        currency: string;
        status: PaymentStatus;
        method: string | null;
        receipt_number: string | null;
        captured_at: Date | null;
        created_at: Date;
      }[]>(
        'p.id',
        'p.appointment_id',
        'a.booking_reference',
        'pat.full_name as patient_name',
        'pu.email as patient_email',
        'd.full_name as doctor_name',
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
      .limit(queryInput.limit)
      .offset(offset);

    const paymentIds = rows.map((r) => r.id);
    const refundsByPayment = new Map<string, RefundSummary[]>();
    if (paymentIds.length > 0) {
      const refundRows = await db('refunds')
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
        }[]>('*');
      for (const r of refundRows) {
        const list = refundsByPayment.get(r.payment_id) ?? [];
        list.push({
          id: r.id,
          paymentId: r.payment_id,
          appointmentId: r.appointment_id,
          razorpayRefundId: r.razorpay_refund_id,
          amountPaise: Number(r.amount_paise),
          status: r.status,
          reason: r.reason,
          processedAt: r.processed_at ? new Date(r.processed_at).toISOString() : null,
          createdAt: new Date(r.created_at).toISOString(),
        });
        refundsByPayment.set(r.payment_id, list);
      }
    }

    return {
      items: rows.map((row) => {
        const refunds = refundsByPayment.get(row.id) ?? [];
        const refundedAmountPaise = refunds
          .filter((r) => r.status === 'INITIATED' || r.status === 'PROCESSED')
          .reduce((sum, r) => sum + r.amountPaise, 0);
        return {
          id: row.id,
          appointmentId: row.appointment_id,
          bookingReference: row.booking_reference,
          patientName: row.patient_name,
          patientEmail: row.patient_email,
          doctorName: row.doctor_name,
          clinicName: row.clinic_name,
          appointmentDate: new Date(row.appointment_date).toISOString().slice(0, 10),
          razorpayOrderId: row.razorpay_order_id,
          razorpayPaymentId: row.razorpay_payment_id,
          amountPaise: Number(row.amount_paise),
          currency: row.currency,
          status: row.status,
          method: row.method,
          receiptNumber: row.receipt_number,
          capturedAt: row.captured_at ? new Date(row.captured_at).toISOString() : null,
          createdAt: new Date(row.created_at).toISOString(),
          refundedAmountPaise,
          refunds,
        };
      }),
      pagination: {
        page: queryInput.page,
        limit: queryInput.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
      },
    };
  }

  async listRefunds(
    queryInput: AdminRefundsQueryInput,
  ): Promise<PaginatedResponse<AdminRefundItem>> {
    const base = db('refunds as r')
      .join('payments as p', 'r.payment_id', 'p.id')
      .join('appointments as a', 'r.appointment_id', 'a.id')
      .join('patients as pat', 'a.patient_id', 'pat.id')
      .join('users as pu', 'pat.user_id', 'pu.id')
      .join('doctors as d', 'a.doctor_id', 'd.id');

    if (queryInput.status) {
      base.where('r.status', queryInput.status);
    }

    if (queryInput.q && queryInput.q.trim()) {
      const pattern = toLikePattern(queryInput.q);
      base.where(function searchRefunds() {
        this.whereILike('a.booking_reference', pattern)
          .orWhereILike('r.razorpay_refund_id', pattern)
          .orWhereILike('p.razorpay_payment_id', pattern)
          .orWhereILike('pat.full_name', pattern)
          .orWhereILike('d.full_name', pattern);
      });
    }

    const countRow = await base.clone().count<{ total: string }>('r.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (queryInput.page - 1) * queryInput.limit;

    const rows = await base
      .clone()
      .select<{
        id: string;
        payment_id: string;
        appointment_id: string;
        booking_reference: string;
        appointment_status: AppointmentStatus;
        patient_name: string;
        patient_email: string;
        doctor_name: string;
        razorpay_refund_id: string | null;
        razorpay_payment_id: string | null;
        amount_paise: number;
        payment_amount_paise: number;
        status: RefundStatus;
        payment_status: PaymentStatus;
        reason: string;
        processed_at: Date | null;
        created_at: Date;
      }[]>(
        'r.id',
        'r.payment_id',
        'r.appointment_id',
        'a.booking_reference',
        'a.status as appointment_status',
        'pat.full_name as patient_name',
        'pu.email as patient_email',
        'd.full_name as doctor_name',
        'r.razorpay_refund_id',
        'p.razorpay_payment_id',
        'r.amount_paise',
        'p.amount_paise as payment_amount_paise',
        'r.status',
        'p.status as payment_status',
        'r.reason',
        'r.processed_at',
        'r.created_at',
      )
      .orderBy('r.created_at', 'desc')
      .limit(queryInput.limit)
      .offset(offset);

    return {
      items: rows.map((row) => ({
        id: row.id,
        paymentId: row.payment_id,
        appointmentId: row.appointment_id,
        bookingReference: row.booking_reference,
        appointmentStatus: row.appointment_status,
        patientName: row.patient_name,
        patientEmail: row.patient_email,
        doctorName: row.doctor_name,
        razorpayRefundId: row.razorpay_refund_id,
        razorpayPaymentId: row.razorpay_payment_id,
        amountPaise: Number(row.amount_paise),
        paymentAmountPaise: Number(row.payment_amount_paise),
        status: row.status,
        paymentStatus: row.payment_status,
        reason: row.reason,
        processedAt: row.processed_at ? new Date(row.processed_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      pagination: {
        page: queryInput.page,
        limit: queryInput.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
      },
    };
  }

  async listIssues(queryInput: AdminIssuesQueryInput): Promise<PaginatedResponse<AdminIssueItem>> {
    const base = db('reported_issues as ri')
      .join('users as ru', 'ri.reported_by', 'ru.id')
      .leftJoin('patients as rp', 'rp.user_id', 'ru.id')
      .leftJoin('doctors as rd', 'rd.user_id', 'ru.id')
      .leftJoin('appointments as a', 'ri.appointment_id', 'a.id')
      .leftJoin('users as resu', 'ri.resolved_by', 'resu.id');

    if (queryInput.status) {
      base.where('ri.status', queryInput.status);
    }

    if (queryInput.q && queryInput.q.trim()) {
      const pattern = toLikePattern(queryInput.q);
      base.where(function searchIssues() {
        this.whereILike('ri.subject', pattern)
          .orWhereILike('ri.category', pattern)
          .orWhereILike('ru.email', pattern)
          .orWhereILike('a.booking_reference', pattern);
      });
    }

    const countRow = await base.clone().count<{ total: string }>('ri.id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (queryInput.page - 1) * queryInput.limit;

    const rows = await base
      .clone()
      .select<{
        id: string;
        reported_by: string;
        reporter_email: string;
        reporter_role: UserRole;
        patient_name: string | null;
        doctor_name: string | null;
        appointment_id: string | null;
        booking_reference: string | null;
        category: string;
        subject: string;
        description: string;
        status: IssueStatus;
        resolution_notes: string | null;
        resolved_by_email: string | null;
        resolved_at: Date | null;
        created_at: Date;
      }[]>(
        'ri.id',
        'ri.reported_by',
        'ru.email as reporter_email',
        'ru.role as reporter_role',
        'rp.full_name as patient_name',
        'rd.full_name as doctor_name',
        'ri.appointment_id',
        'a.booking_reference',
        'ri.category',
        'ri.subject',
        'ri.description',
        'ri.status',
        'ri.resolution_notes',
        'resu.email as resolved_by_email',
        'ri.resolved_at',
        'ri.created_at',
      )
      .orderBy('ri.created_at', 'desc')
      .limit(queryInput.limit)
      .offset(offset);

    return {
      items: rows.map((row) => ({
        id: row.id,
        reportedByUserId: row.reported_by,
        reporterName: row.doctor_name ?? row.patient_name ?? row.reporter_email,
        reporterEmail: row.reporter_email,
        reporterRole: row.reporter_role,
        appointmentId: row.appointment_id,
        bookingReference: row.booking_reference,
        category: row.category,
        subject: row.subject,
        description: row.description,
        status: row.status,
        resolutionNotes: row.resolution_notes,
        resolvedByName: row.resolved_by_email,
        resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      pagination: {
        page: queryInput.page,
        limit: queryInput.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / queryInput.limit)),
      },
    };
  }

  async listAuditLogs(
    filters: { entityType?: string; action?: string; limit?: number } = {},
  ): Promise<AdminAuditLogItem[]> {
    const query = db('audit_logs as al')
      .leftJoin('users as u', 'al.actor_user_id', 'u.id')
      .leftJoin('patients as p', 'p.user_id', 'u.id')
      .leftJoin('doctors as d', 'd.user_id', 'u.id')
      .select<{
        id: string;
        actor_user_id: string | null;
        actor_email: string | null;
        actor_role: UserRole | null;
        patient_name: string | null;
        doctor_name: string | null;
        action: string;
        entity_type: string;
        entity_id: string | null;
        metadata: Record<string, unknown> | string | null;
        ip_address: string | null;
        created_at: Date;
      }[]>(
        'al.id',
        'al.actor_user_id',
        'u.email as actor_email',
        'u.role as actor_role',
        'p.full_name as patient_name',
        'd.full_name as doctor_name',
        'al.action',
        'al.entity_type',
        'al.entity_id',
        'al.metadata',
        'al.ip_address',
        'al.created_at',
      )
      .orderBy('al.created_at', 'desc')
      .limit(Math.min(Math.max(filters.limit ?? 50, 1), 200));

    if (filters.entityType) {
      query.where('al.entity_type', filters.entityType);
    }
    if (filters.action) {
      query.whereILike('al.action', toLikePattern(filters.action));
    }

    const rows = await query;
    return rows.map((row) => ({
      id: row.id,
      actorUserId: row.actor_user_id,
      actorName: row.doctor_name ?? row.patient_name ?? (row.actor_role === 'ADMIN' ? 'Admin' : null),
      actorEmail: row.actor_email,
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata:
        typeof row.metadata === 'string'
          ? (JSON.parse(row.metadata) as Record<string, unknown>)
          : (row.metadata ?? {}),
      ipAddress: row.ip_address,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async getContactSettings(): Promise<PublicContactSettings> {
    const row = await db('platform_settings')
      .where({ key: 'contact_info' })
      .first<{ value: unknown }>();

    const raw =
      typeof row?.value === 'string'
        ? (JSON.parse(row.value) as Record<string, unknown>)
        : ((row?.value as Record<string, unknown> | undefined) ?? {});

    const clean = (val: unknown): string | null =>
      typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;

    return {
      phone: clean(raw.phone),
      whatsapp: clean(raw.whatsapp),
      email: clean(raw.email),
      address: clean(raw.address),
    };
  }
}

export const adminRepository = new AdminRepository();
