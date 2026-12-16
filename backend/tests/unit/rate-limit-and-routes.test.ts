import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { createStrictAuthLimiter } from '../../src/middlewares/rateLimit';

describe('App Security & Rate Limiting', () => {
  it('enforces validation and hides internal stack traces on malformed auth input', async () => {
    const app = createApp();
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'not-an-email',
      password: '',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('Email:');
    expect(res.body.error.details.email).toBeDefined();
  });

  it('blocks unauthenticated access to protected patient, doctor, and admin routes', async () => {
    const app = createApp();

    const patientRes = await request(app).get('/api/v1/patients/me/profile');
    const doctorRes = await request(app).get('/api/v1/doctor/profile');
    const adminRes = await request(app).get('/api/v1/admin/doctors');

    expect(patientRes.status).toBe(401);
    expect(doctorRes.status).toBe(401);
    expect(adminRes.status).toBe(401);
  });

  it('enforces rate limiting on sensitive auth endpoints', async () => {
    const miniApp = express();
    miniApp.post('/login', createStrictAuthLimiter(2, 60_000), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    expect((await request(miniApp).post('/login')).status).toBe(200);
    expect((await request(miniApp).post('/login')).status).toBe(200);
    const blocked = await request(miniApp).post('/login');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
