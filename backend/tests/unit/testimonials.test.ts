import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTestimonialSchema,
  testimonialUploadSignatureSchema,
} from '@hms/shared';
import { createApp } from '../../src/app';
import * as envConfig from '../../src/config/env';
import {
  buildCloudinarySignature,
  buildPosterThumbnailUrl,
  CloudinaryClient,
  verifyCloudinaryResponseSignature,
} from '../../src/modules/testimonials/cloudinary.client';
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

describe('Phase 1 Testimonials Schemas, Cloudinary Signing & RBAC', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates upload signature requests, consent gate, and avatar safety', () => {
    expect(
      testimonialUploadSignatureSchema.safeParse({
        fileName: 'story.mp4',
        contentType: 'video/mp4',
        fileSizeBytes: 5_000_000,
      }).success,
    ).toBe(true);

    expect(
      testimonialUploadSignatureSchema.safeParse({
        fileName: 'virus.exe',
        contentType: 'application/octet-stream',
        fileSizeBytes: 1024,
      }).success,
    ).toBe(false);

    expect(
      createTestimonialSchema.safeParse({
        type: 'TEXT',
        patientDisplayName: 'Asha N.',
        title: 'Quick booking',
        content: 'Easy online booking and accurate live queue updates.',
        status: 'PUBLISHED',
        consentConfirmed: false,
      }).success,
    ).toBe(false);

    expect(
      createTestimonialSchema.safeParse({
        type: 'TEXT',
        patientDisplayName: 'Asha N.',
        title: 'Quick booking',
        content: 'Easy online booking and accurate live queue updates.',
        patientAvatarUrl: 'javascript:alert(1)',
        status: 'DRAFT',
        consentConfirmed: false,
      }).success,
    ).toBe(false);

    expect(
      createTestimonialSchema.safeParse({
        type: 'VIDEO',
        patientDisplayName: 'Vikram S.',
        title: 'Helpful consultation',
        status: 'DRAFT',
        consentConfirmed: true,
      }).success,
    ).toBe(false);
  });

  it('signs upload parameters, verifies Cloudinary response signature, and inspects authoritative resource metadata', async () => {
    vi.spyOn(envConfig, 'getCloudinaryConfig').mockReturnValue({
      cloudName: 'demo-cloud',
      apiKey: '1234567890',
      apiSecret: 'super_secret_cloudinary_key',
      testimonialsFolder: 'hms/testimonials',
      maxVideoBytes: 20 * 1024 * 1024,
    });

    const client = new CloudinaryClient();
    const signed = client.createSignedVideoUpload('hms/testimonials/vid_abc123', 1_760_000_000);

    expect(signed.cloudName).toBe('demo-cloud');
    expect(signed.apiKey).toBe('1234567890');
    expect(signed.publicId).toBe('hms/testimonials/vid_abc123');
    expect(signed.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cloud/video/upload');
    expect(JSON.stringify(signed)).not.toContain('super_secret_cloudinary_key');

    const expectedSig = buildCloudinarySignature(
      {
        allowed_formats: 'mp4,mov,webm',
        overwrite: 'false',
        public_id: 'hms/testimonials/vid_abc123',
        timestamp: 1_760_000_000,
      },
      'super_secret_cloudinary_key',
    );
    expect(signed.signature).toBe(expectedSig);

    const validResponseSig = buildCloudinarySignature(
      { public_id: 'hms/testimonials/vid_abc123', version: '1760000123' },
      'super_secret_cloudinary_key',
    );
    expect(
      verifyCloudinaryResponseSignature({
        publicId: 'hms/testimonials/vid_abc123',
        version: '1760000123',
        signature: validResponseSig,
        apiSecret: 'super_secret_cloudinary_key',
      }),
    ).toBe(true);
    expect(
      verifyCloudinaryResponseSignature({
        publicId: 'hms/testimonials/vid_abc123',
        version: '1760000123',
        signature: '0'.repeat(40),
        apiSecret: 'super_secret_cloudinary_key',
      }),
    ).toBe(false);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          public_id: 'hms/testimonials/vid_abc123',
          version: 1760000123,
          resource_type: 'video',
          format: 'mp4',
          bytes: 2_500_000,
          duration: 34.5,
          width: 1280,
          height: 720,
          secure_url: 'https://res.cloudinary.com/demo-cloud/video/upload/v1760000123/hms/testimonials/vid_abc123.mp4',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const verified = await client.verifyAndFetchVideoResource({
      publicId: 'hms/testimonials/vid_abc123',
      version: '1760000123',
      signature: validResponseSig,
    });

    expect(verified.format).toBe('mp4');
    expect(verified.bytes).toBe(2_500_000);
    expect(verified.thumbnailUrl).toBe(
      buildPosterThumbnailUrl('demo-cloud', 'hms/testimonials/vid_abc123', '1760000123'),
    );

    // Oversized asset returned by Cloudinary API is rejected
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          public_id: 'hms/testimonials/vid_abc123',
          version: 1760000123,
          resource_type: 'video',
          format: 'mp4',
          bytes: 25 * 1024 * 1024,
          secure_url: 'https://res.cloudinary.com/demo-cloud/video/upload/v1/big.mp4',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(
      client.verifyAndFetchVideoResource({
        publicId: 'hms/testimonials/vid_abc123',
        version: '1760000123',
        signature: validResponseSig,
      }),
    ).rejects.toThrow(/20 MB limit/);
  });

  it('blocks Patients, Doctors, and anonymous requests from testimonial upload signatures and CRUD endpoints', async () => {
    const app = createApp();
    const patientToken = signAccessToken({ sub: 'p-1', role: 'PATIENT', email: 'pat@hms.test' });
    const doctorToken = signAccessToken({ sub: 'd-1', role: 'DOCTOR', email: 'doc@hms.test' });

    expect(
      (
        await request(app).post('/api/v1/admin/testimonials/upload-signature').send({
          fileName: 'clip.mp4',
          contentType: 'video/mp4',
          fileSizeBytes: 1000,
        })
      ).status,
    ).toBe(401);

    for (const token of [patientToken, doctorToken]) {
      expect(
        (
          await request(app)
            .post('/api/v1/admin/testimonials/upload-signature')
            .set('Authorization', `Bearer ${token}`)
            .send({ fileName: 'clip.mp4', contentType: 'video/mp4', fileSizeBytes: 1000 })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .post('/api/v1/admin/testimonials')
            .set('Authorization', `Bearer ${token}`)
            .send({
              type: 'TEXT',
              patientDisplayName: 'Test',
              title: 'Unauthorized',
              content: 'Patients cannot post testimonials directly.',
            })
        ).status,
      ).toBe(403);
    }
  });
});
