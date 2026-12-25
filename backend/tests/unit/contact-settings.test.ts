import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminUpdateContactSettingsSchema } from '@hms/shared';
import { createApp } from '../../src/app';
import { adminService } from '../../src/modules/admin/admin.service';
import { signAccessToken, verifyAccessToken } from '../../src/utils/crypto';
import { UnauthorizedError } from '../../src/utils/errors';

vi.mock('../../src/middlewares/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/middlewares/auth')>();
  return {
    ...actual,
    authenticate: (req: Request, _res: Response, next: NextFunction) => {
      const authHeader = req.headers.authorization;
      const token =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      if (!token) {
        next(new UnauthorizedError('Authentication required'));
        return;
      }
      try {
        const decoded = verifyAccessToken(token);
        req.authUser = {
          id: decoded.sub,
          email: decoded.email,
          role: decoded.role,
        };
        next();
      } catch {
        next(new UnauthorizedError('Invalid or expired access token'));
      }
    },
  };
});

describe('Dynamic Footer Contact Settings (Validation, RBAC & Public Endpoint)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates and normalizes phone, whatsapp, email, and address inputs', () => {
    const empty = adminUpdateContactSettingsSchema.safeParse({
      phone: '',
      whatsapp: ' ',
      email: '',
      address: '',
    });
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.data).toEqual({
        phone: null,
        whatsapp: null,
        email: null,
        address: null,
      });
    }

    expect(
      adminUpdateContactSettingsSchema.safeParse({ email: 'not-an-email' }).success,
    ).toBe(false);

    expect(
      adminUpdateContactSettingsSchema.safeParse({ phone: 'abc123' }).success,
    ).toBe(false);

    const valid = adminUpdateContactSettingsSchema.safeParse({
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      email: 'support@careclinic.org',
      address: '22 Residency Rd, Bengaluru',
    });
    expect(valid.success).toBe(true);
  });

  it('serves /api/v1/public/contact without auth and protects /api/v1/admin/settings/contact with ADMIN RBAC', async () => {
    vi.spyOn(adminService, 'getContactSettings').mockResolvedValue({
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      email: 'support@careclinic.org',
      address: null,
    });
    const updateSpy = vi.spyOn(adminService, 'updateContactSettings').mockResolvedValue({
      phone: '+91 99999 88888',
      whatsapp: '+91 99999 77777',
      email: 'desk@careclinic.org',
      address: 'Main Clinic',
    });

    const app = createApp();

    const publicRes = await request(app).get('/api/v1/public/contact');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data).toEqual({
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      email: 'support@careclinic.org',
      address: null,
    });

    const unauthAdmin = await request(app).put('/api/v1/admin/settings/contact').send({
      phone: '+91 99999 88888',
    });
    expect(unauthAdmin.status).toBe(401);

    const patientToken = signAccessToken({ sub: 'u-pat', role: 'PATIENT', email: 'pat@hms.test' });
    const forbiddenPatient = await request(app)
      .put('/api/v1/admin/settings/contact')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ phone: '+91 99999 88888' });
    expect(forbiddenPatient.status).toBe(403);

    const adminToken = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      role: 'ADMIN',
      email: 'admin@hms.test',
    });
    const adminRes = await request(app)
      .put('/api/v1/admin/settings/contact')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        phone: '+91 99999 88888',
        whatsapp: '+91 99999 77777',
        email: 'desk@careclinic.org',
        address: 'Main Clinic',
      });

    expect(adminRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(adminRes.body.data.whatsapp).toBe('+91 99999 77777');
  });
});
