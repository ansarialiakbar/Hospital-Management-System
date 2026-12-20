import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@hms/shared';
import { logger } from '../../config/logger';
import { getRedisConnection } from '../../config/redis';

export interface NotificationJobPayload {
  notificationId: string;
}

let notificationQueue: Queue<NotificationJobPayload> | null = null;

function getNotificationQueue(): Queue<NotificationJobPayload> {
  if (!notificationQueue) {
    notificationQueue = new Queue<NotificationJobPayload>(QUEUE_NAMES.NOTIFICATIONS, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 3000,
        },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
    notificationQueue.on('error', () => {
      // Redis fallback is handled cleanly by DB persistence
    });
  }
  return notificationQueue;
}

export async function dispatchNotificationJob(notificationId: string): Promise<void> {
  try {
    const redis = getRedisConnection();
    if (redis.status === 'end') {
      return;
    }
    const queue = getNotificationQueue();
    await Promise.race([
      queue.add('send-notification', { notificationId }, { jobId: notificationId }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('BullMQ dispatch timed out')), 1500),
      ),
    ]);
  } catch (err) {
    // Notification remains persisted in PostgreSQL as PENDING for worker recovery
    logger.warn({ err, notificationId }, 'BullMQ notification dispatch skipped or failed; persisted in DB');
  }
}

export async function closeNotificationQueue(): Promise<void> {
  if (notificationQueue) {
    const queue = notificationQueue;
    notificationQueue = null;
    await Promise.race([
      queue.close().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ]);
  }
}
