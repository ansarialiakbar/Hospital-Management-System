import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import * as envConfig from '../../src/config/env';
import { closeRedis } from '../../src/config/redis';
import { closeNotificationQueue } from '../../src/modules/notifications/notifications.queue';
import {
  buildCloudinarySignature,
  cloudinaryClient,
} from '../../src/modules/testimonials/cloudinary.client';
import { hashPassword } from '../../src/utils/crypto';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await db.raw('SELECT 1');
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await closeNotificationQueue();
  await closeRedis();
  await closeDb();
});

describe('Testimonials Management & Cloudinary Flow Integration (PostgreSQL)', () => {
  it('supports TEXT/VIDEO lifecycle, consent gate, draft isolation, replacement cleanup, deletion cleanup, and orphan cleanup', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    vi.spyOn(envConfig, 'getCloudinaryConfig').mockReturnValue({
      cloudName: 'hms-demo-cloud',
      apiKey: '9988776655',
      apiSecret: 'cloudinary_test_secret_123456',
      testimonialsFolder: 'hms/testimonials',
      maxVideoBytes: 20 * 1024 * 1024,
    });

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm-testi-${suffix}@hms.test`;

    await db('users').insert({
      email: adminEmail,
      password_hash: await hashPassword('AdminPass@123'),
      role: 'ADMIN',
      is_active: true,
    });

    const adminAgent = request.agent(app);
    const loginRes = await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    expect(loginRes.status).toBe(200);

    // 1. Create TEXT testimonial as DRAFT and confirm hidden publicly
    const draftTextRes = await adminAgent.post('/api/v1/admin/testimonials').send({
      type: 'TEXT',
      patientDisplayName: `Rohan M ${suffix}`,
      title: 'Smooth OPD Token Flow',
      content: 'Booked a cardiology appointment online and tracked my queue token without waiting.',
      doctorName: 'Dr. Ali Akbar · Cardiology',
      status: 'DRAFT',
      isFeatured: true,
      displayOrder: 1,
      consentConfirmed: false,
    });
    expect(draftTextRes.status).toBe(201);
    const textId = draftTextRes.body.data.id as string;

    const publicBefore = await request(app).get('/api/v1/public/testimonials');
    expect(publicBefore.status).toBe(200);
    expect(publicBefore.body.data.some((t: { id: string }) => t.id === textId)).toBe(false);

    // 2. Attempt publish without consent -> blocked with 400
    const noConsentPublish = await adminAgent
      .patch(`/api/v1/admin/testimonials/${textId}`)
      .send({ status: 'PUBLISHED' });
    expect(noConsentPublish.status).toBe(400);

    // 3. Confirm consent & publish -> visible publicly & featured
    const publishText = await adminAgent
      .patch(`/api/v1/admin/testimonials/${textId}`)
      .send({ status: 'PUBLISHED', consentConfirmed: true });
    expect(publishText.status).toBe(200);
    expect(publishText.body.data.publishedAt).toBeTruthy();

    const publicFeatured = await request(app).get('/api/v1/public/testimonials/featured');
    expect(publicFeatured.status).toBe(200);
    expect(publicFeatured.body.data.some((t: { id: string }) => t.id === textId)).toBe(true);

    // 4. Signed upload authorization + verification + VIDEO testimonial creation
    const sigRes1 = await adminAgent.post('/api/v1/admin/testimonials/upload-signature').send({
      fileName: 'patient-review.mp4',
      contentType: 'video/mp4',
      fileSizeBytes: 3_145_728,
    });
    expect(sigRes1.status).toBe(201);
    expect(sigRes1.body.data.publicId).toMatch(/^hms\/testimonials\/vid_/);
    expect(JSON.stringify(sigRes1.body.data)).not.toContain('cloudinary_test_secret_123456');

    const intentId1 = sigRes1.body.data.intentId as string;
    const publicId1 = sigRes1.body.data.publicId as string;
    const verifyRes1 = vi.spyOn(cloudinaryClient, 'verifyAndFetchVideoResource').mockResolvedValueOnce({
      publicId: publicId1,
      version: '1760000100',
      resourceType: 'video',
      format: 'mp4',
      bytes: 3_145_728,
      duration: 28.4,
      width: 1280,
      height: 720,
      secureUrl: `https://res.cloudinary.com/hms-demo-cloud/video/upload/v1760000100/${publicId1}.mp4`,
      thumbnailUrl: `https://res.cloudinary.com/hms-demo-cloud/video/upload/so_auto,f_jpg,q_auto,w_800/v1760000100/${publicId1}.jpg`,
    });

    const verified1 = await adminAgent.post('/api/v1/admin/testimonials/verify-upload').send({
      intentId: intentId1,
      publicId: publicId1,
      version: '1760000100',
      signature: buildCloudinarySignature(
        { public_id: publicId1, version: '1760000100' },
        'cloudinary_test_secret_123456',
      ),
    });
    expect(verified1.status).toBe(200);
    expect(verifyRes1).toHaveBeenCalledTimes(1);

    const videoCreateRes = await adminAgent.post('/api/v1/admin/testimonials').send({
      type: 'VIDEO',
      patientDisplayName: `Sana K ${suffix}`,
      title: 'Video Care Experience',
      content: 'Short description of clinic visit.',
      uploadIntentId: intentId1,
      status: 'DRAFT',
      isFeatured: false,
      displayOrder: 2,
      consentConfirmed: true,
    });
    expect(videoCreateRes.status).toBe(201);
    const videoId = videoCreateRes.body.data.id as string;
    expect(videoCreateRes.body.data.videoPublicId).toBe(publicId1);

    // 5. Replace video -> uploads & verifies new asset first, deletes old asset after DB commit
    const sigRes2 = await adminAgent.post('/api/v1/admin/testimonials/upload-signature').send({
      fileName: 'patient-review-v2.webm',
      contentType: 'video/webm',
      fileSizeBytes: 2_000_000,
    });
    const intentId2 = sigRes2.body.data.intentId as string;
    const publicId2 = sigRes2.body.data.publicId as string;

    vi.spyOn(cloudinaryClient, 'verifyAndFetchVideoResource').mockResolvedValueOnce({
      publicId: publicId2,
      version: '1760000200',
      resourceType: 'video',
      format: 'webm',
      bytes: 2_000_000,
      duration: 21.0,
      width: 1280,
      height: 720,
      secureUrl: `https://res.cloudinary.com/hms-demo-cloud/video/upload/v1760000200/${publicId2}.webm`,
      thumbnailUrl: `https://res.cloudinary.com/hms-demo-cloud/video/upload/so_auto,f_jpg,q_auto,w_800/v1760000200/${publicId2}.jpg`,
    });

    await adminAgent.post('/api/v1/admin/testimonials/verify-upload').send({
      intentId: intentId2,
      publicId: publicId2,
      version: '1760000200',
      signature: buildCloudinarySignature(
        { public_id: publicId2, version: '1760000200' },
        'cloudinary_test_secret_123456',
      ),
    });

    const destroySpy = vi.spyOn(cloudinaryClient, 'destroyVideoAsset').mockResolvedValue('ok');
    const replaceRes = await adminAgent
      .patch(`/api/v1/admin/testimonials/${videoId}`)
      .send({ uploadIntentId: intentId2, status: 'PUBLISHED', consentConfirmed: true });
    expect(replaceRes.status).toBe(200);
    expect(replaceRes.body.data.videoPublicId).toBe(publicId2);
    expect(destroySpy).toHaveBeenCalledWith(publicId1);

    // 6. Delete video testimonial -> deletes DB row + destroys Cloudinary asset
    const deleteRes = await adminAgent.delete(`/api/v1/admin/testimonials/${videoId}`);
    expect(deleteRes.status).toBe(200);
    expect(destroySpy).toHaveBeenCalledWith(publicId2);

    // 7. Cleanup expired unattached upload intent
    const orphanSig = await adminAgent.post('/api/v1/admin/testimonials/upload-signature').send({
      fileName: 'abandoned.mov',
      contentType: 'video/quicktime',
      fileSizeBytes: 1_500_000,
    });
    const orphanId = orphanSig.body.data.intentId as string;
    const orphanPublicId = orphanSig.body.data.publicId as string;
    await db('testimonial_upload_intents')
      .where({ id: orphanId })
      .update({ expires_at: new Date(Date.now() - 60_000) });

    const cleanupRes = await adminAgent.post('/api/v1/admin/testimonials/cleanup-orphans');
    expect(cleanupRes.status).toBe(200);
    expect(cleanupRes.body.data.cleanedCount).toBeGreaterThanOrEqual(1);
    expect(destroySpy).toHaveBeenCalledWith(orphanPublicId);

    const cleanedIntent = await db('testimonial_upload_intents').where({ id: orphanId }).first();
    expect(cleanedIntent?.status).toBe('CLEANED');
  });
});
