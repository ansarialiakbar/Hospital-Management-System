import IORedis from 'ioredis';
import { env } from './env';

let redisClient: IORedis | null = null;

export function getRedisConnection(): IORedis {
  if (!redisClient) {
    redisClient = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      retryStrategy: (times) => {
        if (env.NODE_ENV === 'test' && times > 1) {
          return null;
        }
        return Math.min(times * 250, 3000);
      },
    });
    redisClient.on('error', () => {
      // Handled gracefully by callers; prevents unhandled error events crashing Node
    });
  }
  return redisClient;
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => {
      redisClient?.disconnect();
    });
    redisClient = null;
  }
}
