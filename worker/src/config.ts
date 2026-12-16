import path from 'node:path';
import dotenv from 'dotenv';
import IORedis from 'ioredis';
import knex from 'knex';
import pg from 'pg';
import pino from 'pino';
import { z } from 'zod';

pg.types.setTypeParser(1082, (val: string) => val);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const workerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://hms_user:hms_dev_password@localhost:5432/hms_dev'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_FROM: z.string().default('no-reply@hms.local'),
  RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
  RAZORPAY_TEST_KEY_ID: z.string().optional(),
  RAZORPAY_TEST_KEY_SECRET: z.string().optional(),
  RAZORPAY_LIVE_KEY_ID: z.string().optional(),
  RAZORPAY_LIVE_KEY_SECRET: z.string().optional(),
});

const parsed = workerEnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid worker environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const workerEnv = parsed.data;

export const workerLogger = pino({
  level: workerEnv.NODE_ENV === 'test' ? 'silent' : 'info',
});

export const workerDb = knex({
  client: 'pg',
  connection: workerEnv.DATABASE_URL,
  pool: { min: 1, max: 10 },
});

export function createWorkerRedisConnection(): IORedis {
  return new IORedis(workerEnv.REDIS_URL, {
    maxRetriesPerRequest: null,
  });
}
