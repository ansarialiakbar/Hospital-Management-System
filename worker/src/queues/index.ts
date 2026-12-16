import { Queue } from 'bullmq';
import type IORedis from 'ioredis';
import { QUEUE_NAMES } from '@hms/shared';

export interface NotificationJobData {
  notificationId: string;
}

export interface BookingExpiryJobData {
  appointmentId: string;
}

export interface PaymentReconciliationJobData {
  appointmentId: string;
  paymentId: string;
}

export function createQueues(connection: IORedis) {
  const notificationsQueue = new Queue<NotificationJobData>(QUEUE_NAMES.NOTIFICATIONS, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    },
  });

  const bookingExpiryQueue = new Queue<BookingExpiryJobData>(QUEUE_NAMES.BOOKING_EXPIRY, {
    connection,
  });

  const paymentReconciliationQueue = new Queue<PaymentReconciliationJobData>(
    QUEUE_NAMES.PAYMENT_RECONCILIATION,
    {
      connection,
    },
  );

  return {
    notificationsQueue,
    bookingExpiryQueue,
    paymentReconciliationQueue,
  };
}
