import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://hms_user:hms_dev_password@localhost:5432/hms_dev'),
  TEST_DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://hms_user:hms_dev_password@localhost:5432/hms_test'),
  DATABASE_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  DATABASE_SSL_REJECT_UNAUTHORIZED: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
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
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_TESTIMONIALS_FOLDER: z.string().trim().default('hms/testimonials'),
  TESTIMONIALS_MAX_VIDEO_MB: z.coerce.number().int().min(5).max(500).default(20),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid backend environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export function parseTrustedOrigins(corsOrigin: string): string[] {
  return corsOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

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
  const origins = parseTrustedOrigins(config.CORS_ORIGIN);
  if (origins.length === 0 || origins.some((o) => o === '*')) {
    throw new Error('CORS_ORIGIN cannot use wildcard (*) when credentials are enabled in production');
  }

  if (config.RAZORPAY_MODE === 'live') {
    const keyId = config.RAZORPAY_LIVE_KEY_ID?.trim() ?? '';
    const keySecret = config.RAZORPAY_LIVE_KEY_SECRET?.trim() ?? '';
    const webhookSecret = config.RAZORPAY_LIVE_WEBHOOK_SECRET?.trim() ?? '';
    if (!keyId.startsWith('rzp_live_') || !keySecret || !webhookSecret) {
      throw new Error(
        'Production RAZORPAY_MODE=live requires RAZORPAY_LIVE_KEY_ID (rzp_live_...), RAZORPAY_LIVE_KEY_SECRET, and RAZORPAY_LIVE_WEBHOOK_SECRET',
      );
    }
  } else {
    const testKeyId = config.RAZORPAY_TEST_KEY_ID?.trim() ?? '';
    if (testKeyId && !testKeyId.startsWith('rzp_test_')) {
      throw new Error('RAZORPAY_TEST_KEY_ID must start with rzp_test_ when RAZORPAY_MODE=test');
    }
  }
}

export interface ProductionReadinessReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateProductionReadiness(config: typeof env): ProductionReadinessReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  try {
    assertProductionSecurityConfig({ ...config, NODE_ENV: 'production' });
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Security configuration validation failed');
  }

  if (config.NODE_ENV !== 'production') {
    warnings.push(`NODE_ENV is "${config.NODE_ENV}" (expected "production" on live servers).`);
  }
  if (!config.COOKIE_SECURE) {
    errors.push('COOKIE_SECURE must be true in production so auth cookies are sent over HTTPS only.');
  }
  if (!config.FRONTEND_URL.startsWith('https://')) {
    errors.push('FRONTEND_URL must use https:// in production.');
  }
  const origins = parseTrustedOrigins(config.CORS_ORIGIN);
  if (origins.some((origin) => !origin.startsWith('https://'))) {
    errors.push('All CORS_ORIGIN entries must use https:// in production.');
  }
  if (/localhost|127\.0\.0\.1/.test(config.DATABASE_URL)) {
    warnings.push('DATABASE_URL points to localhost; verify managed PostgreSQL host in production.');
  }
  if (!config.DATABASE_SSL) {
    warnings.push('DATABASE_SSL is false; enable DATABASE_SSL=true for managed cloud PostgreSQL.');
  }
  if (config.RAZORPAY_MODE === 'test') {
    warnings.push(
      'RAZORPAY_MODE is "test"; keep in test mode until all booking, webhook, and refund QA checks pass before switching to live.',
    );
  }
  if (config.SMS_PROVIDER === 'log') {
    warnings.push('SMS_PROVIDER is "log"; configure twilio or webhook before live patient traffic.');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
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

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  testimonialsFolder: string;
  maxVideoBytes: number;
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const apiKey = env.CLOUDINARY_API_KEY?.trim() ?? '';
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim() ?? '';
  const folder = env.CLOUDINARY_TESTIMONIALS_FOLDER.replace(/^\/+|\/+$/g, '') || 'hms/testimonials';

  return {
    cloudName,
    apiKey,
    apiSecret,
    testimonialsFolder: folder,
    maxVideoBytes: env.TESTIMONIALS_MAX_VIDEO_MB * 1024 * 1024,
  };
}
