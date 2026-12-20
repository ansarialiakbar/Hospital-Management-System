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
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .optional(),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://hms_user:hms_dev_password@localhost:5432/hms_dev'),
  DATABASE_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  DATABASE_SSL_REJECT_UNAUTHORIZED: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('no-reply@hms.local'),
  SMS_PROVIDER: z.enum(['none', 'log', 'twilio', 'webhook']).default('log'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_SMS_FROM: z.string().optional(),
  SMS_WEBHOOK_URL: z.string().optional(),
  SMS_WEBHOOK_TOKEN: z.string().optional(),
  WHATSAPP_PROVIDER: z.enum(['none', 'meta', 'twilio']).default('none'),
  TWILIO_WHATSAPP_FROM: z.string().optional(),
  WHATSAPP_META_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_META_PHONE_NUMBER_ID: z.string().optional(),
  REMINDER_LOOKAHEAD_HOURS: z.coerce.number().int().min(1).max(72).default(24),
  DOCTOR_DAILY_SUMMARY_HOUR_LOCAL: z.coerce.number().int().min(0).max(23).default(8),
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

export function assertWorkerProductionConfig(config: typeof workerEnv): void {
  if (config.NODE_ENV !== 'production') return;

  if (config.RAZORPAY_MODE === 'live') {
    const liveKeyId = config.RAZORPAY_LIVE_KEY_ID?.trim() ?? '';
    const liveSecret = config.RAZORPAY_LIVE_KEY_SECRET?.trim() ?? '';
    if (!liveKeyId.startsWith('rzp_live_') || !liveSecret) {
      throw new Error(
        'Worker RAZORPAY_MODE=live requires RAZORPAY_LIVE_KEY_ID (rzp_live_...) and RAZORPAY_LIVE_KEY_SECRET',
      );
    }
  }

  if (
    config.SMS_PROVIDER === 'twilio' &&
    (!config.TWILIO_ACCOUNT_SID?.trim() ||
      !config.TWILIO_AUTH_TOKEN?.trim() ||
      !config.TWILIO_SMS_FROM?.trim())
  ) {
    throw new Error('SMS_PROVIDER=twilio requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_SMS_FROM');
  }

  if (config.SMS_PROVIDER === 'webhook' && !config.SMS_WEBHOOK_URL?.trim()) {
    throw new Error('SMS_PROVIDER=webhook requires SMS_WEBHOOK_URL');
  }

  if (
    config.WHATSAPP_PROVIDER === 'meta' &&
    (!config.WHATSAPP_META_ACCESS_TOKEN?.trim() || !config.WHATSAPP_META_PHONE_NUMBER_ID?.trim())
  ) {
    throw new Error(
      'WHATSAPP_PROVIDER=meta requires WHATSAPP_META_ACCESS_TOKEN and WHATSAPP_META_PHONE_NUMBER_ID',
    );
  }
}

assertWorkerProductionConfig(workerEnv);

export const workerLogger = pino({
  level:
    workerEnv.NODE_ENV === 'test'
      ? 'silent'
      : workerEnv.LOG_LEVEL ?? (workerEnv.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: [
      '*.password',
      '*.pass',
      '*.SMTP_PASS',
      '*.token',
      '*.authToken',
      '*.TWILIO_AUTH_TOKEN',
      '*.WHATSAPP_META_ACCESS_TOKEN',
      '*.keySecret',
      '*.secret',
    ],
    remove: true,
  },
});

export const workerDb = knex({
  client: 'pg',
  connection: workerEnv.DATABASE_SSL
    ? {
        connectionString: workerEnv.DATABASE_URL,
        ssl: { rejectUnauthorized: workerEnv.DATABASE_SSL_REJECT_UNAUTHORIZED },
      }
    : workerEnv.DATABASE_URL,
  pool: { min: 1, max: 10 },
});

export function createWorkerRedisConnection(): IORedis {
  return new IORedis(workerEnv.REDIS_URL, {
    maxRetriesPerRequest: null,
  });
}
