import type { Knex } from 'knex';
import type {
  NotificationChannel,
  NotificationItem,
  NotificationStatus,
  PaginatedResponse,
  UserRole,
} from '@hms/shared';
import { db } from '../../config/db';
import { env } from '../../config/env';

export interface AppointmentNotificationContext {
  appointmentId: string;
  bookingReference: string;
  status: string;
  appointmentDate: string;
  scheduledStartUtc: Date;
  scheduledEndUtc: Date;
  consultationFeePaise: number;
  cancellationReason: string | null;
  patientUserId: string;
  patientEmail: string;
  patientPhone: string | null;
  patientName: string;
  doctorId: string;
  doctorUserId: string;
  doctorEmail: string;
  doctorPhone: string | null;
  doctorName: string;
  clinicName: string;
  clinicAddress: string;
  city: string;
  state: string;
  timezone: string;
  serviceName: string | null;
  receiptNumber: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  paymentAmountPaise: number | null;
  paymentMethod: string | null;
}

export interface NotificationDeliveryLogItem {
  id: string;
  channel: NotificationChannel;
  eventType: string;
  recipient: string;
  subject: string | null;
  status: NotificationStatus;
  attempts: number;
  maxAttempts: number;
  providerMessageId: string | null;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface MultiChannelDispatchInput {
  userId: string;
  email: string;
  phone?: string | null;
  appointmentId?: string | null;
  eventType: string;
  subject: string;
  body: string;
  shortText?: string;
  payload?: Record<string, unknown>;
  dedupeByEventAndAppointment?: boolean;
}

interface NotificationDbRow {
  id: string;
  user_id: string;
  appointment_id: string | null;
  channel: NotificationChannel;
  event_type: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: NotificationStatus;
  read_at: Date | null;
  created_at: Date;
}

export function mapNotificationToDto(row: NotificationDbRow): NotificationItem {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    channel: row.channel,
    eventType: row.event_type,
    subject: row.subject,
    body: row.body,
    status: row.status,
    readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export class NotificationsRepository {
  async listByUser(
    userId: string,
    options: { unreadOnly?: boolean; page: number; limit: number },
  ): Promise<PaginatedResponse<NotificationItem>> {
    const baseQuery = db<NotificationDbRow>('notifications')
      .where({ user_id: userId, channel: 'IN_APP' });

    if (options.unreadOnly) {
      baseQuery.whereNull('read_at');
    }

    const countRow = await baseQuery.clone().count<{ total: string }>('id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (options.page - 1) * options.limit;

    const rows = await baseQuery
      .clone()
      .select('id', 'user_id', 'appointment_id', 'channel', 'event_type', 'recipient', 'subject', 'body', 'status', 'read_at', 'created_at')
      .orderBy('created_at', 'desc')
      .limit(options.limit)
      .offset(offset);

    return {
      items: rows.map(mapNotificationToDto),
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.limit)),
      },
    };
  }

  async countUnreadInApp(userId: string): Promise<number> {
    const row = await db('notifications')
      .where({ user_id: userId, channel: 'IN_APP' })
      .whereNull('read_at')
      .count<{ total: string }>('id as total')
      .first();
    return Number(row?.total ?? 0);
  }

  async markAsRead(userId: string, notificationId: string): Promise<NotificationItem | null> {
    const [updated] = await db<NotificationDbRow>('notifications')
      .where({ id: notificationId, user_id: userId })
      .update({
        status: 'READ',
        read_at: db.raw('COALESCE(read_at, NOW())'),
      })
      .returning('*');

    return updated ? mapNotificationToDto(updated) : null;
  }

  async markAllAsRead(userId: string): Promise<number> {
    const count = await db('notifications')
      .where({ user_id: userId, channel: 'IN_APP' })
      .whereNull('read_at')
      .update({
        status: 'READ',
        read_at: db.fn.now(),
      });
    return count;
  }

  async insertInAppAndEmail(
    input: {
      userId: string;
      email: string;
      appointmentId?: string | null;
      eventType: string;
      subject: string;
      body: string;
      payload?: Record<string, unknown>;
    },
    trx: Knex | Knex.Transaction,
  ): Promise<string[]> {
    const inserted = await trx('notifications')
      .insert([
        {
          user_id: input.userId,
          appointment_id: input.appointmentId ?? null,
          channel: 'IN_APP',
          event_type: input.eventType,
          recipient: input.userId,
          subject: input.subject,
          body: input.body,
          payload: JSON.stringify(input.payload ?? {}),
          status: 'SENT',
          sent_at: trx.fn.now(),
        },
        {
          user_id: input.userId,
          appointment_id: input.appointmentId ?? null,
          channel: 'EMAIL',
          event_type: input.eventType,
          recipient: input.email,
          subject: input.subject,
          body: input.body,
          payload: JSON.stringify(input.payload ?? {}),
          status: 'PENDING',
        },
      ])
      .returning(['id', 'channel']);

    return (inserted as Array<{ id: string; channel: string }>)
      .filter((row) => row.channel === 'EMAIL')
      .map((row) => row.id);
  }

  async findAppointmentNotificationContext(
    appointmentId: string,
  ): Promise<AppointmentNotificationContext | null> {
    const row = await db('appointments as a')
      .join('patients as pat', 'a.patient_id', 'pat.id')
      .join('users as pu', 'pat.user_id', 'pu.id')
      .join('doctors as d', 'a.doctor_id', 'd.id')
      .join('users as du', 'd.user_id', 'du.id')
      .leftJoin('doctor_services as srv', 'a.service_id', 'srv.id')
      .leftJoin('payments as p', function joinCapturedOrLatestPayment() {
        this.on('p.appointment_id', '=', 'a.id').andOnIn('p.status', [
          'CAPTURED',
          'AUTHORIZED',
          'CREATED',
          'REFUND_PENDING',
          'PARTIALLY_REFUNDED',
          'REFUNDED',
        ]);
      })
      .where('a.id', appointmentId)
      .select(
        'a.id as appointment_id',
        'a.booking_reference',
        'a.status',
        'a.appointment_date',
        'a.scheduled_start_utc',
        'a.scheduled_end_utc',
        'a.consultation_fee_paise',
        'a.cancellation_reason',
        'pu.id as patient_user_id',
        'pu.email as patient_email',
        'pu.phone as patient_phone',
        'pat.full_name as patient_name',
        'd.id as doctor_id',
        'du.id as doctor_user_id',
        'du.email as doctor_email',
        'du.phone as doctor_phone',
        'd.full_name as doctor_name',
        'd.clinic_name',
        'd.clinic_address',
        'd.city',
        'd.state',
        'd.timezone',
        'srv.name as service_name',
        'p.receipt_number',
        'p.razorpay_order_id',
        'p.razorpay_payment_id',
        'p.amount_paise as payment_amount_paise',
        'p.method as payment_method',
      )
      .orderByRaw("CASE WHEN p.status = 'CAPTURED' THEN 0 ELSE 1 END")
      .first();

    if (!row) return null;

    return {
      appointmentId: row.appointment_id as string,
      bookingReference: row.booking_reference as string,
      status: row.status as string,
      appointmentDate: String(row.appointment_date).slice(0, 10),
      scheduledStartUtc: new Date(row.scheduled_start_utc as Date | string),
      scheduledEndUtc: new Date(row.scheduled_end_utc as Date | string),
      consultationFeePaise: Number(row.consultation_fee_paise),
      cancellationReason: (row.cancellation_reason as string | null) ?? null,
      patientUserId: row.patient_user_id as string,
      patientEmail: row.patient_email as string,
      patientPhone: (row.patient_phone as string | null) ?? null,
      patientName: row.patient_name as string,
      doctorId: row.doctor_id as string,
      doctorUserId: row.doctor_user_id as string,
      doctorEmail: row.doctor_email as string,
      doctorPhone: (row.doctor_phone as string | null) ?? null,
      doctorName: row.doctor_name as string,
      clinicName: row.clinic_name as string,
      clinicAddress: row.clinic_address as string,
      city: row.city as string,
      state: row.state as string,
      timezone: (row.timezone as string | null) ?? 'Asia/Kolkata',
      serviceName: (row.service_name as string | null) ?? null,
      receiptNumber: (row.receipt_number as string | null) ?? null,
      razorpayOrderId: (row.razorpay_order_id as string | null) ?? null,
      razorpayPaymentId: (row.razorpay_payment_id as string | null) ?? null,
      paymentAmountPaise: row.payment_amount_paise !== null ? Number(row.payment_amount_paise) : null,
      paymentMethod: (row.payment_method as string | null) ?? null,
    };
  }

  async enqueueMultiChannelNotifications(
    input: MultiChannelDispatchInput,
  ): Promise<string[]> {
    if (input.dedupeByEventAndAppointment && input.appointmentId) {
      const existing = await db('notifications')
        .where({
          user_id: input.userId,
          appointment_id: input.appointmentId,
          event_type: input.eventType,
        })
        .first<{ id: string }>();

      if (existing) {
        return [];
      }
    }

    const payloadJson = JSON.stringify(input.payload ?? {});
    const messageText = input.shortText ?? input.body;

    const rowsToInsert: Array<Record<string, unknown>> = [
      {
        user_id: input.userId,
        appointment_id: input.appointmentId ?? null,
        channel: 'IN_APP',
        event_type: input.eventType,
        recipient: input.userId,
        subject: input.subject,
        body: input.body,
        payload: payloadJson,
        status: 'SENT',
        sent_at: db.fn.now(),
      },
      {
        user_id: input.userId,
        appointment_id: input.appointmentId ?? null,
        channel: 'EMAIL',
        event_type: input.eventType,
        recipient: input.email,
        subject: input.subject,
        body: input.body,
        payload: payloadJson,
        status: 'PENDING',
      },
    ];

    if (input.phone && env.SMS_PROVIDER !== 'none') {
      rowsToInsert.push({
        user_id: input.userId,
        appointment_id: input.appointmentId ?? null,
        channel: 'SMS',
        event_type: input.eventType,
        recipient: input.phone,
        subject: input.subject,
        body: messageText,
        payload: payloadJson,
        status: 'PENDING',
      });
    }

    if (input.phone && env.WHATSAPP_PROVIDER !== 'none') {
      rowsToInsert.push({
        user_id: input.userId,
        appointment_id: input.appointmentId ?? null,
        channel: 'WHATSAPP',
        event_type: input.eventType,
        recipient: input.phone,
        subject: input.subject,
        body: messageText,
        payload: payloadJson,
        status: 'PENDING',
      });
    }

    const inserted = await db('notifications').insert(rowsToInsert).returning(['id', 'channel']);
    return (inserted as Array<{ id: string; channel: NotificationChannel }>)
      .filter((row) => row.channel !== 'IN_APP')
      .map((row) => row.id);
  }

  async listDeliveryLogsByAppointment(
    appointmentId: string,
    userId: string,
    role: UserRole,
  ): Promise<NotificationDeliveryLogItem[] | null> {
    if (role !== 'ADMIN') {
      const authorized = await db('appointments as a')
        .join('patients as p', 'a.patient_id', 'p.id')
        .join('doctors as d', 'a.doctor_id', 'd.id')
        .where('a.id', appointmentId)
        .andWhere(function checkParty() {
          this.where('p.user_id', userId).orWhere('d.user_id', userId);
        })
        .first<{ id: string }>('a.id');

      if (!authorized) {
        return null;
      }
    }

    const rows = await db('notifications')
      .where({ appointment_id: appointmentId })
      .whereIn('channel', ['EMAIL', 'SMS', 'WHATSAPP', 'IN_APP'])
      .select(
        'id',
        'channel',
        'event_type',
        'recipient',
        'subject',
        'status',
        'attempts',
        'max_attempts',
        'provider_message_id',
        'last_error',
        'sent_at',
        'created_at',
      )
      .orderBy('created_at', 'desc');

    return rows.map((row) => ({
      id: row.id as string,
      channel: row.channel as NotificationChannel,
      eventType: row.event_type as string,
      recipient: row.recipient as string,
      subject: (row.subject as string | null) ?? null,
      status: row.status as NotificationStatus,
      attempts: Number(row.attempts),
      maxAttempts: Number(row.max_attempts),
      providerMessageId: (row.provider_message_id as string | null) ?? null,
      lastError: (row.last_error as string | null) ?? null,
      sentAt: row.sent_at ? new Date(row.sent_at as Date).toISOString() : null,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }
}

export const notificationsRepository = new NotificationsRepository();
