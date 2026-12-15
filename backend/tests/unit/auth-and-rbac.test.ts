import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  doctorApprovalDecisionSchema,
  registerDoctorSchema,
  registerPatientSchema,
} from '@hms/shared';
import { requireRole } from '../../src/middlewares/auth';
import {
  hashPassword,
  sha256Hex,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyPassword,
  verifyRefreshToken,
} from '../../src/utils/crypto';
import { ForbiddenError, UnauthorizedError } from '../../src/utils/errors';

describe('Crypto & Token Utilities', () => {
  it('hashes and verifies passwords securely', async () => {
    const hash = await hashPassword('StrongPass@123');
    expect(hash).not.toBe('StrongPass@123');
    expect(await verifyPassword('StrongPass@123', hash)).toBe(true);
    expect(await verifyPassword('WrongPass@123', hash)).toBe(false);
  });

  it('signs and verifies access and refresh tokens separately', () => {
    const access = signAccessToken({ sub: 'user-1', role: 'PATIENT', email: 'p@hms.local' });
    const refresh = signRefreshToken({ sub: 'user-1', sessionId: 'sess-1' });

    const decodedAccess = verifyAccessToken(access);
    expect(decodedAccess.sub).toBe('user-1');
    expect(decodedAccess.role).toBe('PATIENT');

    const decodedRefresh = verifyRefreshToken(refresh);
    expect(decodedRefresh.sessionId).toBe('sess-1');

    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
  });

  it('computes deterministic SHA-256 hashes for opaque tokens', () => {
    const h1 = sha256Hex('token-abc');
    const h2 = sha256Hex('token-abc');
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
  });
});

describe('Shared Validation Schemas', () => {
  it('rejects weak passwords on patient registration', () => {
    const result = registerPatientSchema.safeParse({
      fullName: 'Alice',
      email: 'alice@example.com',
      password: 'weak',
    });
    expect(result.success).toBe(false);
  });

  it('accepts valid doctor registration input', () => {
    const result = registerDoctorSchema.safeParse({
      fullName: 'Dr. Kavita Rao',
      email: 'kavita@clinic.in',
      phone: '+919876543210',
      password: 'Doctor@1234',
      registrationNumber: 'KMC-99881',
      clinicName: 'Care Plus Clinic',
      clinicAddress: '100 Indiranagar Main Rd',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 50000,
    });
    expect(result.success).toBe(true);
  });

  it('requires rejectionReason when rejecting or suspending a doctor', () => {
    const missingReason = doctorApprovalDecisionSchema.safeParse({ status: 'REJECTED' });
    expect(missingReason.success).toBe(false);

    const validApproval = doctorApprovalDecisionSchema.safeParse({ status: 'APPROVED' });
    expect(validApproval.success).toBe(true);
  });
});

describe('RBAC Middleware', () => {
  it('denies unauthenticated requests with UnauthorizedError', () => {
    const req = {} as Request;
    const res = {} as Response;
    const next = vi.fn() as unknown as NextFunction;

    requireRole('ADMIN')(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
  });

  it('prevents patients from accessing doctor or admin endpoints', () => {
    const req = {
      authUser: { id: 'u1', email: 'p@hms.local', role: 'PATIENT' },
    } as Request;
    const res = {} as Response;
    const next = vi.fn() as unknown as NextFunction;

    requireRole('ADMIN')(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));

    const nextDoc = vi.fn() as unknown as NextFunction;
    requireRole('DOCTOR')(req, res, nextDoc);
    expect(nextDoc).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it('allows matching role', () => {
    const req = {
      authUser: { id: 'u2', email: 'a@hms.local', role: 'ADMIN' },
    } as Request;
    const res = {} as Response;
    const next = vi.fn() as unknown as NextFunction;

    requireRole('ADMIN')(req, res, next);
    expect(next).toHaveBeenCalledWith();
  });
});
