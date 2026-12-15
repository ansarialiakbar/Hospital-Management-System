import type { Knex } from 'knex';
import type { NotificationChannel, NotificationStatus } from '@hms/shared';
import { workerDb, workerLogger } from '../config';

export interface NotificationRow {
  id: string;
  user_id: string;
  channel: NotificationChannel;
  event_type: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: NotificationStatus;
  attempts: number;
  max_attempts: number;
}

export interface NotificationTransport {
  send(notification: NotificationRow): Promise<{ providerMessageId: string }>;
}

export const defaultNotificationTransport: NotificationTransport = {
  async send(notification: NotificationRow) {
    workerLogger.info(
      {
        notificationId: notification.id,
        channel: notification.channel,
        eventType: notification.event_type,
      },
      'Delivering notification',
    );
    return { providerMessageId: `local-${notification.id}` };
  },
};

export async function processNotificationById(
  notificationId: string,
  db: Knex = workerDb,
  transport: NotificationTransport = defaultNotificationTransport,
): Promise<'SENT' | 'SKIPPED' | 'FAILED'> {
  const record = await db<NotificationRow>('notifications').where({ id: notificationId }).first();
  if (!record) {
    return 'SKIPPED';
  }

  if (record.status === 'SENT' || record.status === 'READ') {
    return 'SKIPPED';
  }

  await db('notifications').where({ id: notificationId }).update({
    status: 'PROCESSING',
    attempts: record.attempts + 1,
  });

  try {
    const result = await transport.send(record);
    await db('notifications').where({ id: notificationId }).update({
      status: 'SENT',
      provider_message_id: result.providerMessageId,
      sent_at: db.fn.now(),
      last_error: null,
    });
    return 'SENT';
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown delivery error';
    const nextDelaySeconds = Math.min(300, Math.pow(2, record.attempts + 1) * 5);
    await db('notifications')
      .where({ id: notificationId })
      .update({
        status: 'FAILED',
        last_error: message,
        next_retry_at: db.raw(`NOW() + (? * INTERVAL '1 second')`, [nextDelaySeconds]),
      });
    throw err;
  }
}
