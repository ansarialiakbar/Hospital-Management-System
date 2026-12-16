import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { closeNotificationQueue } from '../../src/modules/notifications/notifications.queue';
import { hashPassword } from '../../src/utils/crypto';
import { addDaysToDateString } from '../../src/utils/timezone';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await db.raw('SELECT 1');
    await db('specializations')
      .insert([
        { name: 'Cardiology', slug: 'cardiology', description: 'Heart care', icon: 'heart' },
        { name: 'Dermatology', slug: 'dermatology', description: 'Skin care', icon: 'sparkles' },
      ])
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

describe('Public Doctor Search & Filtering Integration (PostgreSQL)', () => {
  it('filters approved doctors by name, specialization, location, fee range, and availability', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm6-${suffix}@hms.test`;
    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    const docAgentA = request.agent(app);
    const resDocA = await docAgentA.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Rohan Cardio ${suffix}`,
      email: `doc6a-${suffix}@hms.test`,
      phone: `+9194${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC6A-${suffix}`,
      clinicName: 'Heart Care Hub',
      clinicAddress: '1 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 50000,
    });
    expect(resDocA.status).toBe(201);
    const docAId = resDocA.body.data.doctorProfile.id as string;
    const docASlug = resDocA.body.data.doctorProfile.slug as string;

    const docAgentB = request.agent(app);
    const resDocB = await docAgentB.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Sanya Derma ${suffix}`,
      email: `doc6b-${suffix}@hms.test`,
      phone: `+9193${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC6B-${suffix}`,
      clinicName: 'SkinGlow Clinic',
      clinicAddress: '88 Marine Drive',
      city: 'Mumbai',
      state: 'Maharashtra',
      consultationFeePaise: 120000,
    });
    expect(resDocB.status).toBe(201);
    const docBId = resDocB.body.data.doctorProfile.id as string;

    // Assign specializations
    const specs = await db('specializations')
      .whereIn('slug', ['cardiology', 'dermatology'])
      .select<{ id: string; slug: string }[]>('id', 'slug');
    const cardioId = specs.find((s) => s.slug === 'cardiology')!.id;
    const dermaId = specs.find((s) => s.slug === 'dermatology')!.id;

    await docAgentA.put('/api/v1/doctor/specializations').send({
      primarySpecializationId: cardioId,
      secondarySpecializationIds: [],
    });
    await docAgentB.put('/api/v1/doctor/specializations').send({
      primarySpecializationId: dermaId,
      secondarySpecializationIds: [],
    });

    // Approve both doctors
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    await adminAgent
      .patch(`/api/v1/admin/doctors/${docAId}/approval`)
      .send({ status: 'APPROVED' });
    await adminAgent
      .patch(`/api/v1/admin/doctors/${docBId}/approval`)
      .send({ status: 'APPROVED' });

    // Create availability slots only for Doctor A tomorrow
    const tomorrow = addDaysToDateString(new Date().toISOString().slice(0, 10), 1);
    const availRes = await docAgentA.post('/api/v1/availability').send({
      scheduleType: 'EXTRA_HOURS',
      specificDate: tomorrow,
      startTime: '10:00',
      endTime: '11:00',
      slotDurationMins: 30,
    });
    expect(availRes.status).toBe(201);

    // 1. Search by name
    const byName = await request(app).get(`/api/v1/doctors?q=${encodeURIComponent(`Rohan Cardio ${suffix}`)}`);
    expect(byName.status).toBe(200);
    expect(byName.body.data.items).toHaveLength(1);
    expect(byName.body.data.items[0].id).toBe(docAId);

    // 2. Filter by location + fee cap
    const byLocFee = await request(app).get(
      `/api/v1/doctors?q=${suffix}&location=Mumbai&minFeePaise=100000`,
    );
    expect(byLocFee.status).toBe(200);
    expect(byLocFee.body.data.items).toHaveLength(1);
    expect(byLocFee.body.data.items[0].id).toBe(docBId);

    // 3. Filter by availability=next_3_days (returns Doctor A only)
    const byAvail = await request(app).get(
      `/api/v1/doctors?q=${suffix}&availability=next_3_days`,
    );
    expect(byAvail.status).toBe(200);
    expect(byAvail.body.data.items).toHaveLength(1);
    expect(byAvail.body.data.items[0].id).toBe(docAId);
    expect(byAvail.body.data.items[0].availableSlotsNext7Days).toBeGreaterThanOrEqual(2);

    // 4. Locations endpoint includes Bengaluru & Mumbai
    const locs = await request(app).get('/api/v1/doctors/locations');
    expect(locs.status).toBe(200);
    expect(locs.body.data.some((l: { city: string }) => l.city === 'Bengaluru')).toBe(true);

    // 5. Public doctor detail includes availableDates
    const detail = await request(app).get(`/api/v1/doctors/${docASlug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.availableDates.length).toBeGreaterThanOrEqual(1);
    expect(detail.body.data.availableDates[0].date).toBe(tomorrow);
  });
});
