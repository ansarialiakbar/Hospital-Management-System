import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { closeNotificationQueue } from '../../src/modules/notifications/notifications.queue';
import { hashPassword } from '../../src/utils/crypto';
import { addDaysToDateString, getDayOfWeekFromDateString } from '../../src/utils/timezone';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await db.raw('SELECT 1');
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

describe('Doctor Availability & Slot Generation Integration (PostgreSQL)', () => {
  it('enforces overlap checks, past-slot guards, break/cap slot generation, public filtering, and booked-slot preservation', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const suffix = Date.now();
    const doctorEmail = `doc5-${suffix}@hms.test`;
    const adminEmail = `adm5-${suffix}@hms.test`;
    const patientEmail = `pat5-${suffix}@hms.test`;

    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    // Register doctor & patient
    const doctorAgent = request.agent(app);
    const regDoc = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Arjun Mehta ${suffix}`,
      email: doctorEmail,
      phone: `+9195${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC5-${suffix}`,
      clinicName: 'Pulse Clinic',
      clinicAddress: '10 Brigade Rd',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 70000,
    });
    expect(regDoc.status).toBe(201);
    const doctorId = regDoc.body.data.doctorProfile.id as string;
    const doctorSlug = regDoc.body.data.doctorProfile.slug as string;

    const patientAgent = request.agent(app);
    const regPat = await patientAgent.post('/api/v1/auth/register/patient').send({
      fullName: 'Test Patient 5',
      email: patientEmail,
      password: 'PatientPass@123',
    });
    expect(regPat.status).toBe(201);
    const patientId = regPat.body.data.patientProfile.id as string;

    // Admin approves doctor
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });

    // Pick a future target date 5 days ahead
    const targetDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 5);
    const targetDow = getDayOfWeekFromDateString(targetDate);

    // 1. Create weekly schedule on targetDow: 09:00-13:00, break 11:00-11:30, 30-min slots, max 4/day
    const createWeeklyRes = await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '09:00',
      endTime: '13:00',
      breakStartTime: '11:00',
      breakEndTime: '11:30',
      slotDurationMins: 30,
      maxAppointments: 4,
    });
    expect(createWeeklyRes.status).toBe(201);
    const weeklyRuleId = createWeeklyRes.body.data.rule.id as string;

    // 2. Reject overlapping weekly rule on the same day
    const overlapWeeklyRes = await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '12:00',
      endTime: '15:00',
    });
    expect(overlapWeeklyRes.status).toBe(409);
    expect(overlapWeeklyRes.body.error.code).toBe('SCHEDULE_OVERLAP');

    // 3. Reject generating or blocking past dates
    const pastDate = '2020-01-01';
    const pastBlockRes = await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'HOLIDAY',
      specificDate: pastDate,
      reason: 'Old date',
    });
    expect(pastBlockRes.status).toBe(400);

    // 4. Public slots for targetDate reflect maxAppointments = 4
    const publicSlotsRes = await request(app).get(
      `/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`,
    );
    expect(publicSlotsRes.status).toBe(200);
    expect(publicSlotsRes.body.data).toHaveLength(4);
    const firstSlotId = publicSlotsRes.body.data[0].id as string;

    // 5. Simulate an existing booked slot on targetDate
    await db('appointment_slots')
      .where({ id: firstSlotId })
      .update({ status: 'BOOKED' });
    await db('appointments').insert({
      booking_reference: `HMS-5-${suffix}`,
      patient_id: patientId,
      doctor_id: doctorId,
      slot_id: firstSlotId,
      appointment_date: targetDate,
      scheduled_start_utc: publicSlotsRes.body.data[0].startTimeUtc,
      scheduled_end_utc: publicSlotsRes.body.data[0].endTimeUtc,
      status: 'CONFIRMED',
      estimated_duration_mins: 30,
      consultation_fee_paise: 70000,
    });

    // Public endpoint must NOT expose the BOOKED slot (only 3 AVAILABLE remain)
    const afterBookPublicRes = await request(app).get(
      `/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`,
    );
    expect(afterBookPublicRes.status).toBe(200);
    expect(afterBookPublicRes.body.data).toHaveLength(3);

    // 6. Deleting weekly rule must preserve the BOOKED slot and warn doctor
    const deleteWeeklyRes = await doctorAgent.delete(`/api/v1/availability/${weeklyRuleId}`);
    expect(deleteWeeklyRes.status).toBe(200);
    expect(deleteWeeklyRes.body.data.preservedBookedSlots).toBe(1);

    const preservedSlot = await db('appointment_slots').where({ id: firstSlotId }).first();
    expect(preservedSlot).toBeDefined();
    expect(preservedSlot.status).toBe('BOOKED');

    // 7. Adding HOLIDAY preserves the BOOKED slot and hides all slots from patients
    const holidayRes = await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'HOLIDAY',
      specificDate: targetDate,
      reason: 'Medical Conference',
    });
    expect(holidayRes.status).toBe(201);
    expect(holidayRes.body.data.preservedBookedSlots).toBe(1);

    const holidayPublicSlotsRes = await request(app).get(
      `/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`,
    );
    expect(holidayPublicSlotsRes.status).toBe(200);
    expect(holidayPublicSlotsRes.body.data).toHaveLength(0);
  });
});
