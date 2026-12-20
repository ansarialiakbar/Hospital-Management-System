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
        if (env.NODE_ENV === 'test') {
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
    const client = redisClient;
    redisClient = null;
    if (client.status === 'ready') {
      await Promise.race([
        client.quit().catch(() => {
          client.disconnect();
        }),
        new Promise<void>((resolve) =>
          setTimeout(() => {
            client.disconnect();
            resolve();
          }, 500),
        ),
      ]);
    } else {
      client.disconnect();
    }
  }
}
