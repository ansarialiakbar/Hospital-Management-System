import { Worker } from 'bullmq';
import { QUEUE_NAMES } from '@hms/shared';
import { createWorkerRedisConnection, workerDb, workerLogger } from './config';
import { sweepPendingNotifications } from './jobs/schedulers';
import { processNotificationById } from './processors/notification.processor';
import { createQueues, type NotificationJobData } from './queues';

async function main(): Promise<void> {
  const connection = createWorkerRedisConnection();
  const queues = createQueues(connection);

  const notificationWorker = new Worker<NotificationJobData>(
    QUEUE_NAMES.NOTIFICATIONS,
    async (job) => {
      await processNotificationById(job.data.notificationId);
    },
    {
      connection,
      concurrency: 5,
    },
  );

  notificationWorker.on('failed', (job, err) => {
    workerLogger.error({ jobId: job?.id, err }, 'Notification worker job failed');
  });

  const sweepTimer = setInterval(() => {
    void sweepPendingNotifications(queues.notificationsQueue).catch((err) => {
      workerLogger.error({ err }, 'Notification DB sweep failed');
    });
  }, 30_000);

  workerLogger.info('HMS BullMQ worker started');

  const shutdown = async () => {
    clearInterval(sweepTimer);
    await notificationWorker.close();
    await queues.notificationsQueue.close();
    await queues.bookingExpiryQueue.close();
    await queues.paymentReconciliationQueue.close();
    await connection.quit();
    await workerDb.destroy();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
