import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@hms/shared';
import { logger } from '../../config/logger';
import { getRedisConnection } from '../../config/redis';

export interface PaymentReconciliationJobData {
  appointmentId: string;
  paymentId: string;
}

let paymentReconciliationQueue: Queue<PaymentReconciliationJobData> | null = null;

function getPaymentReconciliationQueue(): Queue<PaymentReconciliationJobData> {
  if (!paymentReconciliationQueue) {
    paymentReconciliationQueue = new Queue<PaymentReconciliationJobData>(
      QUEUE_NAMES.PAYMENT_RECONCILIATION,
      {
        connection: getRedisConnection(),
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 500,
          removeOnFail: 1000,
        },
      },
    );
  }
  return paymentReconciliationQueue;
}

export async function dispatchPaymentReconciliationJob(
  appointmentId: string,
  paymentId: string,
  delayMs = 120_000,
): Promise<void> {
  try {
    const queue = getPaymentReconciliationQueue();
    await Promise.race([
      queue.add(
        'reconcile-payment',
        { appointmentId, paymentId },
        {
          jobId: `reconcile-${paymentId}`,
          delay: Math.max(0, delayMs),
        },
      ),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('BullMQ dispatch timed out')), 1500),
      ),
    ]);
  } catch (err) {
    logger.warn(
      { err, appointmentId, paymentId },
      'BullMQ payment reconciliation dispatch skipped or failed; DB sweeper will cover reconciliation',
    );
  }
}

export async function closePaymentReconciliationQueue(): Promise<void> {
  if (paymentReconciliationQueue) {
    await paymentReconciliationQueue.close().catch(() => {});
    paymentReconciliationQueue = null;
  }
}
