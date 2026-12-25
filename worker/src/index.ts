import dns from 'node:dns';
import net from 'node:net';
import { Worker } from 'bullmq';

dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily?.(false);
import { QUEUE_NAMES } from '@hms/shared';
import { createWorkerRedisConnection, workerDb, workerLogger } from './config';
import {
  scheduleAppointmentReminders,
  scheduleDoctorDailySummaries,
  sweepPendingNotifications,
} from './jobs/schedulers';
import {
  expireBookingReservationById,
  sweepExpiredBookingReservations,
} from './processors/booking-expiry.processor';
import { processNotificationById } from './processors/notification.processor';
import {
  reconcilePaymentById,
  sweepUncertainPayments,
} from './processors/payment-reconciliation.processor';
import {
  createQueues,
  type BookingExpiryJobData,
  type NotificationJobData,
  type PaymentReconciliationJobData,
} from './queues';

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

  const bookingExpiryWorker = new Worker<BookingExpiryJobData>(
    QUEUE_NAMES.BOOKING_EXPIRY,
    async (job) => {
      await expireBookingReservationById(job.data.appointmentId);
    },
    {
      connection,
      concurrency: 5,
    },
  );

  bookingExpiryWorker.on('failed', (job, err) => {
    workerLogger.error({ jobId: job?.id, err }, 'Booking expiry worker job failed');
  });

  const paymentReconciliationWorker = new Worker<PaymentReconciliationJobData>(
    QUEUE_NAMES.PAYMENT_RECONCILIATION,
    async (job) => {
      await reconcilePaymentById(job.data.paymentId);
    },
    {
      connection,
      concurrency: 3,
    },
  );

  paymentReconciliationWorker.on('failed', (job, err) => {
    workerLogger.error({ jobId: job?.id, err }, 'Payment reconciliation worker job failed');
  });

  const sweepTimer = setInterval(() => {
    void sweepPendingNotifications(queues.notificationsQueue).catch((err) => {
      workerLogger.error({ err }, 'Notification DB sweep failed');
    });
    void sweepExpiredBookingReservations().catch((err) => {
      workerLogger.error({ err }, 'Booking expiry DB sweep failed');
    });
    void sweepUncertainPayments().catch((err) => {
      workerLogger.error({ err }, 'Payment reconciliation DB sweep failed');
    });
  }, 30_000);

  const maintenanceTimer = setInterval(() => {
    void scheduleAppointmentReminders(queues.notificationsQueue).catch((err) => {
      workerLogger.error({ err }, 'Appointment reminder scheduler failed');
    });
    void scheduleDoctorDailySummaries(queues.notificationsQueue).catch((err) => {
      workerLogger.error({ err }, 'Doctor daily summary scheduler failed');
    });
  }, 300_000);

  workerLogger.info('HMS BullMQ worker started');

  const shutdown = async () => {
    clearInterval(sweepTimer);
    clearInterval(maintenanceTimer);
    await notificationWorker.close();
    await bookingExpiryWorker.close();
    await paymentReconciliationWorker.close();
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
