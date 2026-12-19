import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { assertProductionSecurityConfig, env } from '../../src/config/env';
import { errorHandler } from '../../src/middlewares/errorHandler';
import { ForbiddenError } from '../../src/utils/errors';

describe('Phase 13 Security, CSRF, HTTP Headers & Error Hardening', () => {
  it('blocks cookie-authenticated cross-origin mutations via CSRF guard while allowing Razorpay webhooks', async () => {
    const app = createApp();

    // Cross-origin POST with auth cookie must be blocked with 403
    const evilOriginRes = await request(app)
      .post('/api/v1/patients/me/profile')
      .set('Cookie', ['hms_access_token=dummy_token'])
      .set('Origin', 'https://evil-attacker.example')
      .send({ fullName: 'Hacked' });

    expect(evilOriginRes.status).toBe(403);
    expect(evilOriginRes.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');

    // Cross-origin POST with mismatched Referer (and no Origin) must also be blocked
    const evilRefererRes = await request(app)
      .post('/api/v1/patients/me/profile')
      .set('Cookie', ['hms_access_token=dummy_token'])
      .set('Referer', 'https://evil-attacker.example/form.html')
      .send({ fullName: 'Hacked' });

    expect(evilRefererRes.status).toBe(403);
    expect(evilRefererRes.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');

    // Razorpay webhook endpoint is exempt from browser Origin check and fails closed on missing signature
    const webhookRes = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('Origin', 'https://api.razorpay.com')
      .send({ event: 'payment.captured' });

    expect(webhookRes.status).not.toBe(403);
  });

  it('sets Helmet security headers and Cache-Control: no-store on sensitive endpoints', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/auth/me');

    expect(res.status).toBe(401);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('sanitizes PostgreSQL SQLSTATE errors without exposing schema or SQL internals', () => {
    const createMockRes = () => {
      const state: { statusCode: number; body: unknown } = { statusCode: 200, body: null };
      const res = {
        status(code: number) {
          state.statusCode = code;
          return this;
        },
        json(payload: unknown) {
          state.body = payload;
          return this;
        },
      };
      return { res, state };
    };

    const req = { path: '/test', method: 'GET' } as never;
    const next = (() => undefined) as never;

    const { res: res22p02, state: st22p02 } = createMockRes();
    const err22p02 = Object.assign(new Error('invalid input syntax for type uuid: "abc"'), {
      code: '22P02',
    });
    errorHandler(err22p02, req, res22p02 as never, next);
    expect(st22p02.statusCode).toBe(400);
    expect((st22p02.body as { error: { code: string; message: string } }).error.code).toBe(
      'INVALID_INPUT',
    );
    expect((st22p02.body as { error: { message: string } }).error.message).not.toContain('uuid');

    const { res: res40p01, state: st40p01 } = createMockRes();
    const err40p01 = Object.assign(new Error('deadlock detected on table appointments'), {
      code: '40P01',
    });
    errorHandler(err40p01, req, res40p01 as never, next);
    expect(st40p01.statusCode).toBe(409);
    expect((st40p01.body as { error: { code: string } }).error.code).toBe('CONCURRENCY_CONFLICT');

    const { res: resForbidden, state: stForbidden } = createMockRes();
    errorHandler(new ForbiddenError('Denied', 'FORBIDDEN'), req, resForbidden as never, next);
    expect(stForbidden.statusCode).toBe(403);
  });

  it('rejects insecure default/identical JWT secrets and wildcard CORS in production config validation', () => {
    expect(() =>
      assertProductionSecurityConfig({
        ...env,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'dev-only-access-secret-change-in-production-32chars',
        JWT_REFRESH_SECRET: 'a-very-strong-unique-refresh-secret-64-chars-long-random',
        CORS_ORIGIN: 'https://app.hms.example',
      }),
    ).toThrow(/default JWT secrets/i);

    expect(() =>
      assertProductionSecurityConfig({
        ...env,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'same-strong-secret-used-twice-which-is-unsafe-1234',
        JWT_REFRESH_SECRET: 'same-strong-secret-used-twice-which-is-unsafe-1234',
        CORS_ORIGIN: 'https://app.hms.example',
      }),
    ).toThrow(/must be distinct/i);

    expect(() =>
      assertProductionSecurityConfig({
        ...env,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'prod-unique-access-secret-at-least-32-chars-random-1',
        JWT_REFRESH_SECRET: 'prod-unique-refresh-secret-at-least-32-chars-random-2',
        CORS_ORIGIN: '*',
      }),
    ).toThrow(/wildcard/i);

    expect(() =>
      assertProductionSecurityConfig({
        ...env,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'prod-unique-access-secret-at-least-32-chars-random-1',
        JWT_REFRESH_SECRET: 'prod-unique-refresh-secret-at-least-32-chars-random-2',
        CORS_ORIGIN: 'https://app.hms.example',
      }),
    ).not.toThrow();
  });
});
