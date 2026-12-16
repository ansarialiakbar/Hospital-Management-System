import type { Queue } from 'bullmq';
import type { Knex } from 'knex';
import { workerDb, workerEnv, workerLogger } from '../config';
import type { NotificationJobData } from '../queues';

function formatClinicDateTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  }).format(date);
}

function getLocalDateAndHour(date: Date, timeZone: string): { dateStr: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  return { dateStr: `${year}-${month}-${day}`, hour };
}

export async function sweepPendingNotifications(
  notificationsQueue: Queue<NotificationJobData>,
): Promise<number> {
  const pendingRows = await workerDb<{ id: string }>('notifications')
    .select('id')
    .whereIn('status', ['PENDING', 'FAILED'])
    .andWhere('next_retry_at', '<=', workerDb.fn.now())
    .andWhereRaw('attempts < max_attempts')
    .limit(50);

  for (const row of pendingRows) {
    await notificationsQueue.add(
      'send-notification',
      { notificationId: row.id },
      { jobId: `${row.id}-sweep` },
    );
  }

  if (pendingRows.length > 0) {
    workerLogger.info({ count: pendingRows.length }, 'Enqueued pending notifications from DB sweep');
  }

  return pendingRows.length;
}

export async function scheduleAppointmentReminders(
  notificationsQueue: Queue<NotificationJobData>,
  db: Knex = workerDb,
  lookaheadHours: number = workerEnv.REMINDER_LOOKAHEAD_HOURS,
): Promise<number> {
  const upcoming = await db('appointments as a')
    .join('patients as pat', 'a.patient_id', 'pat.id')
    .join('users as pu', 'pat.user_id', 'pu.id')
    .join('doctors as d', 'a.doctor_id', 'd.id')
    .where('a.status', 'CONFIRMED')
    .andWhereRaw('a.scheduled_start_utc > NOW()')
    .andWhereRaw(`a.scheduled_start_utc <= NOW() + (? * INTERVAL '1 hour')`, [lookaheadHours])
    .whereNotExists(function checkReminderSent() {
      this.select(db.raw('1'))
        .from('notifications as n')
        .whereRaw('n.appointment_id = a.id')
        .andWhere('n.event_type', 'APPOINTMENT_REMINDER');
    })
    .select<{
      appointment_id: string;
      booking_reference: string;
      scheduled_start_utc: Date | string;
      patient_user_id: string;
      patient_name: string;
      patient_email: string;
      patient_phone: string | null;
      doctor_name: string;
      clinic_name: string;
      clinic_address: string;
      timezone: string | null;
    }[]>(
      'a.id as appointment_id',
      'a.booking_reference',
      'a.scheduled_start_utc',
      'pu.id as patient_user_id',
      'pat.full_name as patient_name',
      'pu.email as patient_email',
      'pu.phone as patient_phone',
      'd.full_name as doctor_name',
      'd.clinic_name',
      'd.clinic_address',
      'd.timezone',
    )
    .limit(50);

  let createdReminders = 0;

  for (const row of upcoming) {
    const timeZone = row.timezone ?? 'Asia/Kolkata';
    const when = formatClinicDateTime(new Date(row.scheduled_start_utc), timeZone);
    const subject = `Reminder: Upcoming Appointment (${row.booking_reference}) · ${row.doctor_name}`;
    const body = [
      `Hello ${row.patient_name},`,
      `This is a reminder for your upcoming appointment (${row.booking_reference}) with ${row.doctor_name}.`,
      `Time: ${when} (${timeZone})`,
      `Clinic: ${row.clinic_name}, ${row.clinic_address}`,
    ].join('\n');

    const payloadJson = JSON.stringify({
      bookingReference: row.booking_reference,
      scheduledStartUtc: new Date(row.scheduled_start_utc).toISOString(),
    });

    const rowsToInsert: Array<Record<string, unknown>> = [
      {
        user_id: row.patient_user_id,
        appointment_id: row.appointment_id,
        channel: 'IN_APP',
        event_type: 'APPOINTMENT_REMINDER',
        recipient: row.patient_user_id,
        subject,
        body,
        payload: payloadJson,
        status: 'SENT',
        sent_at: db.fn.now(),
      },
      {
        user_id: row.patient_user_id,
        appointment_id: row.appointment_id,
        channel: 'EMAIL',
        event_type: 'APPOINTMENT_REMINDER',
        recipient: row.patient_email,
        subject,
        body,
        payload: payloadJson,
        status: 'PENDING',
      },
    ];

    if (row.patient_phone && workerEnv.SMS_PROVIDER !== 'none') {
      rowsToInsert.push({
        user_id: row.patient_user_id,
        appointment_id: row.appointment_id,
        channel: 'SMS',
        event_type: 'APPOINTMENT_REMINDER',
        recipient: row.patient_phone,
        subject,
        body: `HMS Reminder: Ref ${row.booking_reference} with ${row.doctor_name} at ${when} (${row.clinic_name}).`,
        payload: payloadJson,
        status: 'PENDING',
      });
    }

    if (row.patient_phone && workerEnv.WHATSAPP_PROVIDER !== 'none') {
      rowsToInsert.push({
        user_id: row.patient_user_id,
        appointment_id: row.appointment_id,
        channel: 'WHATSAPP',
        event_type: 'APPOINTMENT_REMINDER',
        recipient: row.patient_phone,
        subject,
        body: `HMS Reminder: Ref ${row.booking_reference} with ${row.doctor_name} at ${when} (${row.clinic_name}).`,
        payload: payloadJson,
        status: 'PENDING',
      });
    }

    const inserted = await db('notifications').insert(rowsToInsert).returning(['id', 'channel']);
    for (const notif of inserted as Array<{ id: string; channel: string }>) {
      if (notif.channel !== 'IN_APP') {
        await notificationsQueue.add(
          'send-notification',
          { notificationId: notif.id },
          { jobId: notif.id },
        );
      }
    }
    createdReminders += 1;
  }

  return createdReminders;
}

export async function scheduleDoctorDailySummaries(
  notificationsQueue: Queue<NotificationJobData>,
  db: Knex = workerDb,
  now: Date = new Date(),
  summaryHourLocal: number = workerEnv.DOCTOR_DAILY_SUMMARY_HOUR_LOCAL,
): Promise<number> {
  const doctors = await db('doctors as d')
    .join('users as u', 'd.user_id', 'u.id')
    .where({ 'd.approval_status': 'APPROVED', 'u.is_active': true })
    .select<{
      doctor_id: string;
      user_id: string;
      full_name: string;
      email: string;
      timezone: string | null;
    }[]>('d.id as doctor_id', 'u.id as user_id', 'd.full_name', 'u.email', 'd.timezone');

  let summariesCreated = 0;

  for (const doc of doctors) {
    const timeZone = doc.timezone ?? 'Asia/Kolkata';
    const { dateStr, hour } = getLocalDateAndHour(now, timeZone);

    if (hour < summaryHourLocal) {
      continue;
    }

    const existing = await db('notifications')
      .where({ user_id: doc.user_id, event_type: 'DOCTOR_DAILY_SUMMARY' })
      .whereRaw(`payload->>'summaryDate' = ?`, [dateStr])
      .first<{ id: string }>();

    if (existing) {
      continue;
    }

    const todaysAppointments = await db('appointments as a')
      .join('patients as pat', 'a.patient_id', 'pat.id')
      .where({ 'a.doctor_id': doc.doctor_id, 'a.appointment_date': dateStr })
      .whereIn('a.status', ['CONFIRMED', 'ARRIVED', 'IN_CONSULTATION'])
      .select<{
        booking_reference: string;
        scheduled_start_utc: Date | string;
        patient_name: string;
      }[]>('a.booking_reference', 'a.scheduled_start_utc', 'pat.full_name as patient_name')
      .orderBy('a.scheduled_start_utc', 'asc');

    if (todaysAppointments.length === 0) {
      continue;
    }

    const lines = todaysAppointments.map((appt) => {
      const timeLabel = formatClinicDateTime(new Date(appt.scheduled_start_utc), timeZone);
      return `- ${timeLabel}: ${appt.patient_name} (${appt.booking_reference})`;
    });

    const subject = `Daily Appointment Summary (${dateStr}) · ${todaysAppointments.length} Scheduled`;
    const body = [
      `Good morning ${doc.full_name},`,
      `You have ${todaysAppointments.length} confirmed appointment(s) for ${dateStr} (${timeZone}):`,
      ...lines,
    ].join('\n');

    const payloadJson = JSON.stringify({
      summaryDate: dateStr,
      appointmentCount: todaysAppointments.length,
    });

    const inserted = await db('notifications')
      .insert([
        {
          user_id: doc.user_id,
          appointment_id: null,
          channel: 'IN_APP',
          event_type: 'DOCTOR_DAILY_SUMMARY',
          recipient: doc.user_id,
          subject,
          body,
          payload: payloadJson,
          status: 'SENT',
          sent_at: db.fn.now(),
        },
        {
          user_id: doc.user_id,
          appointment_id: null,
          channel: 'EMAIL',
          event_type: 'DOCTOR_DAILY_SUMMARY',
          recipient: doc.email,
          subject,
          body,
          payload: payloadJson,
          status: 'PENDING',
        },
      ])
      .returning(['id', 'channel']);

    for (const notif of inserted as Array<{ id: string; channel: string }>) {
      if (notif.channel === 'EMAIL') {
        await notificationsQueue.add(
          'send-notification',
          { notificationId: notif.id },
          { jobId: notif.id },
        );
      }
    }

    summariesCreated += 1;
  }

  return summariesCreated;
}
