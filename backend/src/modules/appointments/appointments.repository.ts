import type { Knex } from 'knex';
import type {
  AppointmentStatus,
  AppointmentStatusHistoryItem,
  BookingDetailResponse,
  PaymentStatus,
  RefundStatus,
  RefundSummary,
} from '@hms/shared';
import { db } from '../../config/db';

interface BookingDetailJoinedRow {
  id: string;
  booking_reference: string;
  status: AppointmentStatus;
  appointment_date: Date | string;
  scheduled_start_utc: Date;
  scheduled_end_utc: Date;
  estimated_duration_mins: number;
  consultation_fee_paise: number;
  reason_for_visit: string | null;
  reservation_expires_at: Date | null;
  queue_number: number | null;
  doctor_id: string;
  doctor_slug: string;
  doctor_name: string;
  doctor_specialization: string | null;
  clinic_name: string;
  clinic_address: string;
  city: string;
  state: string;
  timezone: string;
  service_id: string | null;
  service_name: string | null;
  service_duration_mins: number | null;
  service_fee_paise: number | null;
  payment_id: string | null;
  payment_status: PaymentStatus | null;
  payment_amount_paise: number | null;
  payment_currency: string | null;
  razorpay_order_id: string | null;
}

export class AppointmentsRepository {
  async findBookingDetailForPatient(
    patientId: string,
    appointmentId: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<BookingDetailResponse | null> {
    const row = await trx('appointments as a')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .leftJoin('doctor_specializations as ds', function joinPrimarySpec() {
        this.on('ds.doctor_id', '=', 'd.id').andOnVal('ds.is_primary', '=', true);
      })
      .leftJoin('specializations as s', 'ds.specialization_id', 's.id')
      .leftJoin('doctor_services as dsvc', 'a.service_id', 'dsvc.id')
      .leftJoin('payments as p', function joinPayment() {
        this.on('p.appointment_id', '=', 'a.id').andOnIn('p.status', [
          'CREATED',
          'AUTHORIZED',
          'CAPTURED',
          'REFUND_PENDING',
          'PARTIALLY_REFUNDED',
          'REFUNDED',
        ]);
      })
      .where({ 'a.id': appointmentId, 'a.patient_id': patientId })
      .select<BookingDetailJoinedRow>(
        'a.id',
        'a.booking_reference',
        'a.status',
        'a.appointment_date',
        'a.scheduled_start_utc',
        'a.scheduled_end_utc',
        'a.estimated_duration_mins',
        'a.consultation_fee_paise',
        'a.reason_for_visit',
        'a.reservation_expires_at',
        'a.queue_number',
        'd.id as doctor_id',
        'd.slug as doctor_slug',
        'd.full_name as doctor_name',
        's.name as doctor_specialization',
        'd.clinic_name',
        'd.clinic_address',
        'd.city',
        'd.state',
        'd.timezone',
        'dsvc.id as service_id',
        'dsvc.name as service_name',
        'dsvc.duration_mins as service_duration_mins',
        'dsvc.fee_paise as service_fee_paise',
        'p.id as payment_id',
        'p.status as payment_status',
        'p.amount_paise as payment_amount_paise',
        'p.currency as payment_currency',
        'p.razorpay_order_id',
      )
      .first();

    if (!row) return null;

    const [historyRows, refundRows] = await Promise.all([
      trx('appointment_status_history')
        .where({ appointment_id: appointmentId })
        .select<{
          id: string;
          from_status: AppointmentStatus | null;
          to_status: AppointmentStatus;
          reason: string | null;
          created_at: Date;
        }[]>('id', 'from_status', 'to_status', 'reason', 'created_at')
        .orderBy('created_at', 'asc'),
      trx('refunds')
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

    const history: AppointmentStatusHistoryItem[] = historyRows.map((h) => ({
      id: h.id,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      reason: h.reason,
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
      id: row.id,
      bookingReference: row.booking_reference,
      status: row.status,
      appointmentDate:
        row.appointment_date instanceof Date
          ? row.appointment_date.toISOString().slice(0, 10)
          : String(row.appointment_date).slice(0, 10),
      scheduledStartUtc: new Date(row.scheduled_start_utc).toISOString(),
      scheduledEndUtc: new Date(row.scheduled_end_utc).toISOString(),
      estimatedDurationMins: row.estimated_duration_mins,
      consultationFeePaise: row.consultation_fee_paise,
      reasonForVisit: row.reason_for_visit,
      reservationExpiresAt: row.reservation_expires_at
        ? new Date(row.reservation_expires_at).toISOString()
        : null,
      queueNumber: row.queue_number,
      doctor: {
        id: row.doctor_id,
        slug: row.doctor_slug,
        fullName: row.doctor_name,
        primarySpecialization: row.doctor_specialization,
        clinicName: row.clinic_name,
        clinicAddress: row.clinic_address,
        city: row.city,
        state: row.state,
        timezone: row.timezone,
      },
      service: row.service_id
        ? {
            id: row.service_id,
            name: row.service_name ?? '',
            durationMins: row.service_duration_mins,
            feePaise: row.service_fee_paise,
          }
        : null,
      payment: row.payment_id
        ? {
            id: row.payment_id,
            status: row.payment_status as PaymentStatus,
            amountPaise: Number(row.payment_amount_paise ?? 0),
            currency: row.payment_currency ?? 'INR',
            razorpayOrderId: row.razorpay_order_id ?? '',
          }
        : null,
      history,
      refunds,
    };
  }
}

export const appointmentsRepository = new AppointmentsRepository();
