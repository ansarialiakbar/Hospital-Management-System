import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { db } from '../../src/config/db';
import {
  assertProductionSecurityConfig,
  env,
  parseTrustedOrigins,
  validateProductionReadiness,
} from '../../src/config/env';
import * as redisConfig from '../../src/config/redis';

describe('Phase 15 Production Readiness, Health & CORS Hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces strict Razorpay live/test credential validation in production', () => {
    const baseProdEnv: typeof env = {
      ...env,
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'a'.repeat(64),
      JWT_REFRESH_SECRET: 'b'.repeat(64),
      CORS_ORIGIN: 'https://care.example.com',
      FRONTEND_URL: 'https://care.example.com',
      COOKIE_SECURE: true,
    };

    expect(() =>
      assertProductionSecurityConfig({
        ...baseProdEnv,
        RAZORPAY_MODE: 'live',
        RAZORPAY_LIVE_KEY_ID: 'rzp_test_wrong_prefix',
        RAZORPAY_LIVE_KEY_SECRET: 'live_secret',
        RAZORPAY_LIVE_WEBHOOK_SECRET: 'live_webhook_secret',
      }),
    ).toThrow(/RAZORPAY_MODE=live/);

    expect(() =>
      assertProductionSecurityConfig({
        ...baseProdEnv,
        RAZORPAY_MODE: 'live',
        RAZORPAY_LIVE_KEY_ID: 'rzp_live_valid_id',
        RAZORPAY_LIVE_KEY_SECRET: 'live_secret',
        RAZORPAY_LIVE_WEBHOOK_SECRET: '',
      }),
    ).toThrow(/RAZORPAY_LIVE_WEBHOOK_SECRET/);

    expect(() =>
      assertProductionSecurityConfig({
        ...baseProdEnv,
        RAZORPAY_MODE: 'test',
        RAZORPAY_TEST_KEY_ID: 'rzp_live_in_test_mode',
      }),
    ).toThrow(/RAZORPAY_TEST_KEY_ID must start with rzp_test_/);

    expect(() =>
      assertProductionSecurityConfig({
        ...baseProdEnv,
        RAZORPAY_MODE: 'live',
        RAZORPAY_LIVE_KEY_ID: 'rzp_live_valid_id',
        RAZORPAY_LIVE_KEY_SECRET: 'live_secret',
        RAZORPAY_LIVE_WEBHOOK_SECRET: 'live_webhook_secret',
      }),
    ).not.toThrow();
  });

  it('reports blocking errors vs operational warnings via validateProductionReadiness', () => {
    const failing = validateProductionReadiness({
      ...env,
      NODE_ENV: 'development',
      JWT_ACCESS_SECRET: 'a'.repeat(64),
      JWT_REFRESH_SECRET: 'b'.repeat(64),
      COOKIE_SECURE: false,
      FRONTEND_URL: 'http://care.example.com',
      CORS_ORIGIN: 'http://care.example.com',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/hms_dev',
      DATABASE_SSL: false,
      RAZORPAY_MODE: 'test',
      SMS_PROVIDER: 'log',
    });

    expect(failing.ok).toBe(false);
    expect(failing.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('COOKIE_SECURE'),
        expect.stringContaining('FRONTEND_URL must use https://'),
        expect.stringContaining('CORS_ORIGIN entries must use https://'),
      ]),
    );
    expect(failing.warnings.length).toBeGreaterThanOrEqual(4);

    const ready = validateProductionReadiness({
      ...env,
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'a'.repeat(64),
      JWT_REFRESH_SECRET: 'b'.repeat(64),
      COOKIE_SECURE: true,
      FRONTEND_URL: 'https://care.example.com',
      CORS_ORIGIN: 'https://care.example.com,https://admin.example.com/',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/hms_prod',
      DATABASE_SSL: true,
      RAZORPAY_MODE: 'live',
      RAZORPAY_LIVE_KEY_ID: 'rzp_live_ready_key',
      RAZORPAY_LIVE_KEY_SECRET: 'live_secret',
      RAZORPAY_LIVE_WEBHOOK_SECRET: 'live_webhook_secret',
      SMS_PROVIDER: 'twilio',
    });

    expect(ready.ok).toBe(true);
    expect(ready.errors).toHaveLength(0);
    expect(ready.warnings).toHaveLength(0);
  });

  it('normalizes trusted origins and restricts CORS headers to configured origins', async () => {
    expect(parseTrustedOrigins(' https://care.example.com/ , https://portal.example.com/// ')).toEqual([
      'https://care.example.com',
      'https://portal.example.com',
    ]);

    vi.spyOn(db, 'raw').mockResolvedValue({ rows: [{ '?column?': 1 }] } as never);
    const app = createApp();
    const trustedOrigin = parseTrustedOrigins(env.CORS_ORIGIN)[0] ?? 'http://localhost:3000';

    const allowedRes = await request(app).get('/api/v1/health').set('Origin', trustedOrigin);
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(trustedOrigin);
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const blockedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted.attacker.test');
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns /api/v1/health and /api/v1/ready status accurately when dependencies succeed or fail', async () => {
    const app = createApp();

    vi.spyOn(db, 'raw').mockResolvedValue({ rows: [{ '?column?': 1 }] } as never);
    vi.spyOn(redisConfig, 'getRedisConnection').mockReturnValue({
      ping: vi.fn().mockResolvedValue('PONG'),
    } as never);

    const healthOk = await request(app).get('/api/v1/health');
    expect(healthOk.status).toBe(200);
    expect(healthOk.body.success).toBe(true);
    expect(healthOk.body.data.db).toBe('connected');
    expect(healthOk.body.data.razorpayMode).toBe(env.RAZORPAY_MODE);
    expect(typeof healthOk.body.data.uptimeSeconds).toBe('number');

    const readyOk = await request(app).get('/api/v1/ready');
    expect(readyOk.status).toBe(200);
    expect(readyOk.body.data).toEqual({
      status: 'ready',
      db: 'connected',
      redis: 'connected',
      razorpayMode: env.RAZORPAY_MODE,
    });

    vi.spyOn(redisConfig, 'getRedisConnection').mockReturnValue({
      ping: vi.fn().mockRejectedValue(new Error('ECONNREFUSED secret_redis_url')),
    } as never);

    const readyDegraded = await request(app).get('/api/v1/ready');
    expect(readyDegraded.status).toBe(503);
    expect(readyDegraded.body.success).toBe(false);
    expect(readyDegraded.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(readyDegraded.body.error.details).toEqual({
      db: 'connected',
      redis: 'unavailable',
    });
    expect(JSON.stringify(readyDegraded.body)).not.toContain('secret_redis_url');

    vi.spyOn(db, 'raw').mockRejectedValue(new Error('pg failure'));
    const healthDown = await request(app).get('/api/v1/health');
    expect(healthDown.status).toBe(503);
    expect(healthDown.body.error.code).toBe('DB_UNAVAILABLE');
  });
});
