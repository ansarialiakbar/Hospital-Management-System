import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://hms_user:hms_dev_password@localhost:5432/hms_dev'),
  TEST_DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://hms_user:hms_dev_password@localhost:5432/hms_test'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters')
    .default('dev-only-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters')
    .default('dev-only-refresh-secret-change-in-production-32char'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  PASSWORD_RESET_EXPIRES_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
  RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
  RAZORPAY_TEST_KEY_ID: z.string().optional(),
  RAZORPAY_TEST_KEY_SECRET: z.string().optional(),
  RAZORPAY_TEST_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_LIVE_KEY_ID: z.string().optional(),
  RAZORPAY_LIVE_KEY_SECRET: z.string().optional(),
  RAZORPAY_LIVE_WEBHOOK_SECRET: z.string().optional(),
  SMS_PROVIDER: z.enum(['none', 'log', 'twilio', 'webhook']).default('log'),
  WHATSAPP_PROVIDER: z.enum(['none', 'meta', 'twilio']).default('none'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid backend environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export function assertProductionSecurityConfig(config: typeof env): void {
  if (config.NODE_ENV !== 'production') return;

  const devDefaults = new Set([
    'dev-only-access-secret-change-in-production-32chars',
    'dev-only-refresh-secret-change-in-production-32char',
    'replace-with-at-least-32-char-random-access-secret',
    'replace-with-at-least-32-char-random-refresh-secret',
  ]);

  if (devDefaults.has(config.JWT_ACCESS_SECRET) || devDefaults.has(config.JWT_REFRESH_SECRET)) {
    throw new Error('Production deployment cannot use default JWT secrets');
  }
  if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production');
  }
  if (config.CORS_ORIGIN.split(',').some((o) => o.trim() === '*')) {
    throw new Error('CORS_ORIGIN cannot use wildcard (*) when credentials are enabled in production');
  }
}

assertProductionSecurityConfig(env);

export interface RazorpayCredentials {
  mode: 'test' | 'live';
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export function getRazorpayCredentials(): RazorpayCredentials {
  const isLive = env.RAZORPAY_MODE === 'live';
  const keyId = (isLive ? env.RAZORPAY_LIVE_KEY_ID : env.RAZORPAY_TEST_KEY_ID)?.trim() ?? '';
  const keySecret =
    (isLive ? env.RAZORPAY_LIVE_KEY_SECRET : env.RAZORPAY_TEST_KEY_SECRET)?.trim() ?? '';
  const webhookSecret =
    (isLive ? env.RAZORPAY_LIVE_WEBHOOK_SECRET : env.RAZORPAY_TEST_WEBHOOK_SECRET)?.trim() ?? '';

  if (isLive && keyId && !keyId.startsWith('rzp_live_')) {
    throw new Error('RAZORPAY_LIVE_KEY_ID must be a live key (rzp_live_...) when RAZORPAY_MODE=live');
  }
  if (!isLive && keyId && !keyId.startsWith('rzp_test_')) {
    throw new Error('RAZORPAY_TEST_KEY_ID must be a test key (rzp_test_...) when RAZORPAY_MODE=test');
  }

  return {
    mode: env.RAZORPAY_MODE,
    keyId,
    keySecret,
    webhookSecret,
  };
}
