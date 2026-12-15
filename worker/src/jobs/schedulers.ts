import type { Queue } from 'bullmq';
import { workerDb, workerLogger } from '../config';
import type { NotificationJobData } from '../queues';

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
