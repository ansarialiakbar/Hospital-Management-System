import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { closeNotificationQueue } from '../../src/modules/notifications/notifications.queue';
import { hashPassword } from '../../src/utils/crypto';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await db.raw('SELECT 1');
    await db('specializations')
      .insert({ name: 'Cardiology', slug: 'cardiology', description: 'Heart care', icon: 'heart' })
      .onConflict('slug')
      .ignore();
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

afterAll(async () => {
  await closeNotificationQueue();
  await closeRedis();
  await closeDb();
});

describe('Doctor Profile Management & Public Discovery (PostgreSQL)', () => {
  it('stores dynamic doctor profile details and exposes them publicly only after approval', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const suffix = Date.now();
    const doctorEmail = `doc4-${suffix}@hms.test`;
    const adminEmail = `adm4-${suffix}@hms.test`;

    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    // 1. Register doctor
    const doctorAgent = request.agent(app);
    const regRes = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Meera Iyer ${suffix}`,
      email: doctorEmail,
      phone: `+9196${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC4-${suffix}`,
      clinicName: 'Lotus Heart Center',
      clinicAddress: '22 Church Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 90000,
    });
    expect(regRes.status).toBe(201);
    const doctorId = regRes.body.data.doctorProfile.id as string;
    const doctorSlug = regRes.body.data.doctorProfile.slug as string;

    // 2. Unapproved doctor is hidden from public profile endpoint
    const hiddenRes = await request(app).get(`/api/v1/doctors/${doctorSlug}`);
    expect(hiddenRes.status).toBe(404);

    // 3. Doctor fetches catalog and updates profile, specializations, qualifications, services
    const catalogRes = await doctorAgent.get('/api/v1/doctor/catalog');
    expect(catalogRes.status).toBe(200);
    const cardiology = (catalogRes.body.data.specializations as Array<{ id: string; slug: string }>).find(
      (s) => s.slug === 'cardiology',
    );
    expect(cardiology).toBeDefined();

    const syncSpecRes = await doctorAgent.put('/api/v1/doctor/specializations').send({
      primarySpecializationId: cardiology!.id,
      secondarySpecializationIds: [],
    });
    expect(syncSpecRes.status).toBe(200);

    const qualRes = await doctorAgent.post('/api/v1/doctor/qualifications').send({
      degree: 'DM Cardiology',
      institution: 'CMC Vellore',
      yearCompleted: 2018,
    });
    expect(qualRes.status).toBe(201);

    const svcRes = await doctorAgent.post('/api/v1/doctor/services').send({
      name: `Echocardiography ${suffix}`,
      description: '2D Echo evaluation',
      durationMins: 30,
      feePaise: 150000,
      isActive: true,
    });
    expect(svcRes.status).toBe(201);

    const updateCoreRes = await doctorAgent.put('/api/v1/doctor/profile').send({
      expertise: ['Hypertension', 'Heart Failure'],
      languagesSpoken: ['English', 'Tamil', 'Kannada'],
      consultationDurationMins: 20,
      experienceYears: 9,
      bio: 'Senior interventional cardiologist.',
    });
    expect(updateCoreRes.status).toBe(200);

    // 4. Admin approves doctor
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    const approveRes = await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });
    expect(approveRes.status).toBe(200);

    // 5. Public doctor profile now returns dynamic DB data
    const publicDetailRes = await request(app).get(`/api/v1/doctors/${doctorSlug}`);
    expect(publicDetailRes.status).toBe(200);
    expect(publicDetailRes.body.data.primarySpecialization).toBe('Cardiology');
    expect(publicDetailRes.body.data.qualifications).toHaveLength(1);
    expect(publicDetailRes.body.data.qualifications[0].degree).toBe('DM Cardiology');
    expect(publicDetailRes.body.data.expertise).toEqual(['Hypertension', 'Heart Failure']);
    expect(publicDetailRes.body.data.services).toHaveLength(1);
    expect(publicDetailRes.body.data.consultationDurationMins).toBe(20);
  });
});
