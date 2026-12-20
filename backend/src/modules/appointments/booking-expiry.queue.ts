import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@hms/shared';
import { logger } from '../../config/logger';
import { getRedisConnection } from '../../config/redis';

export interface BookingExpiryJobData {
  appointmentId: string;
}

let bookingExpiryQueue: Queue<BookingExpiryJobData> | null = null;

function getBookingExpiryQueue(): Queue<BookingExpiryJobData> {
  if (!bookingExpiryQueue) {
    bookingExpiryQueue = new Queue<BookingExpiryJobData>(QUEUE_NAMES.BOOKING_EXPIRY, {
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
    bookingExpiryQueue.on('error', () => {
      // Redis fallback is handled cleanly by DB expiry sweeps
    });
  }
  return bookingExpiryQueue;
}

export async function dispatchBookingExpiryJob(
  appointmentId: string,
  delayMs: number,
): Promise<void> {
  try {
    const redis = getRedisConnection();
    if (redis.status === 'end') {
      return;
    }
    const queue = getBookingExpiryQueue();
    await Promise.race([
      queue.add(
        'expire-reservation',
        { appointmentId },
        {
          jobId: `expire-${appointmentId}`,
          delay: Math.max(0, delayMs),
        },
      ),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('BullMQ dispatch timed out')), 1500),
      ),
    ]);
  } catch (err) {
    logger.warn(
      { err, appointmentId },
      'BullMQ booking expiry dispatch skipped or failed; DB fallback sweep will cover expiry',
    );
  }
}

export async function closeBookingExpiryQueue(): Promise<void> {
  if (bookingExpiryQueue) {
    const queue = bookingExpiryQueue;
    bookingExpiryQueue = null;
    await Promise.race([
      queue.close().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ]);
  }
}
