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
    dbAvailable = true;
    await db.migrate.latest();
  } catch {
    dbAvailable = false;
  }
});

afterAll(async () => {
  await closeNotificationQueue();
  await closeRedis();
  await closeDb();
});

describe('Auth & RBAC Integration (PostgreSQL)', () => {
  it('runs complete patient, doctor, and admin auth + RBAC lifecycle', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const suffix = Date.now();
    const patientEmail = `patient-${suffix}@hms.test`;
    const doctorEmail = `doctor-${suffix}@hms.test`;
    const adminEmail = `admin-${suffix}@hms.test`;

    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    const patientAgent = request.agent(app);
    const regPatientRes = await patientAgent.post('/api/v1/auth/register/patient').send({
      fullName: 'Test Patient',
      email: patientEmail,
      phone: `+9198${String(suffix).slice(-8)}`,
      password: 'PatientPass@123',
    });
    expect(regPatientRes.status).toBe(201);
    expect(regPatientRes.body.data.user.role).toBe('PATIENT');

    expect((await patientAgent.get('/api/v1/doctor/profile')).status).toBe(403);
    expect((await patientAgent.get('/api/v1/admin/doctors')).status).toBe(403);

    const updatePatientRes = await patientAgent.patch('/api/v1/patients/me/profile').send({
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    expect(updatePatientRes.status).toBe(200);
    expect(updatePatientRes.body.data.city).toBe('Bengaluru');

    const doctorAgent = request.agent(app);
    const regDoctorRes = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: 'Dr. Priya Nair',
      email: doctorEmail,
      phone: `+9197${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `REG-${suffix}`,
      clinicName: 'Care Clinic',
      clinicAddress: '45 Residency Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 60000,
    });
    expect(regDoctorRes.status).toBe(201);
    expect(regDoctorRes.body.data.doctorProfile.approvalStatus).toBe('PENDING');
    const doctorId = regDoctorRes.body.data.doctorProfile.id as string;

    expect((await doctorAgent.get('/api/v1/admin/doctors')).status).toBe(403);

    const adminAgent = request.agent(app);
    const adminLoginRes = await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    expect(adminLoginRes.status).toBe(200);

    const approveRes = await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approvalStatus).toBe('APPROVED');

    const refreshRes = await patientAgent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);

    const logoutRes = await patientAgent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect((await patientAgent.get('/api/v1/auth/me')).status).toBe(401);
  });
});
