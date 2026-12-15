import type { Knex } from 'knex';
import type {
  NotificationChannel,
  NotificationItem,
  NotificationStatus,
  PaginatedResponse,
} from '@hms/shared';
import { db } from '../../config/db';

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
}

export const notificationsRepository = new NotificationsRepository();
