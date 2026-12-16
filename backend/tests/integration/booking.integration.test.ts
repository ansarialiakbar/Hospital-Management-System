import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { closeBookingExpiryQueue } from '../../src/modules/appointments/booking-expiry.queue';
import { appointmentsService } from '../../src/modules/appointments/appointments.service';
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
  await closeBookingExpiryQueue();
  await closeNotificationQueue();
  await closeRedis();
  await closeDb();
});

describe('Appointment Booking Engine Integration (PostgreSQL)', () => {
  it('prevents double booking under concurrency, enforces ownership, reclaims expired holds, and preserves protected payments', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm7-${suffix}@hms.test`;
    const doctorEmail = `doc7-${suffix}@hms.test`;
    const patient1Email = `pat7a-${suffix}@hms.test`;
    const patient2Email = `pat7b-${suffix}@hms.test`;

    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    const doctorAgent = request.agent(app);
    const regDoc = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Kavita Nair ${suffix}`,
      email: doctorEmail,
      phone: `+9197${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC7-${suffix}`,
      clinicName: 'Care Heart Center',
      clinicAddress: '22 Residency Rd',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 60000,
    });
    expect(regDoc.status).toBe(201);
    const doctorId = regDoc.body.data.doctorProfile.id as string;
    const doctorSlug = regDoc.body.data.doctorProfile.slug as string;

    const patient1Agent = request.agent(app);
    const regPat1 = await patient1Agent.post('/api/v1/auth/register/patient').send({
      fullName: 'Booking Patient A',
      email: patient1Email,
      password: 'PatientPass@123',
    });
    expect(regPat1.status).toBe(201);

    const patient2Agent = request.agent(app);
    const regPat2 = await patient2Agent.post('/api/v1/auth/register/patient').send({
      fullName: 'Booking Patient B',
      email: patient2Email,
      password: 'PatientPass@123',
    });
    expect(regPat2.status).toBe(201);

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });

    // Add a doctor service with server-verified fee override (850 INR)
    const svcRes = await doctorAgent.post('/api/v1/doctor/services').send({
      name: 'Comprehensive Echo Check',
      description: 'Heart ultrasound consultation',
      durationMins: 30,
      feePaise: 85000,
      isActive: true,
    });
    expect(svcRes.status).toBe(201);
    const serviceId = svcRes.body.data.id as string;

    // Create weekly availability & generate slots 6 days ahead
    const targetDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 6);
    const targetDow = getDayOfWeekFromDateString(targetDate);

    const ruleRes = await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '10:00',
      endTime: '12:00',
      slotDurationMins: 30,
      maxAppointments: 4,
    });
    expect(ruleRes.status).toBe(201);

    const genRes = await doctorAgent.post('/api/v1/availability/generate-slots').send({
      fromDate: targetDate,
      toDate: targetDate,
    });
    expect(genRes.status).toBe(200);

    const slotsRes = await request(app).get(`/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`);
    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.data.length).toBeGreaterThanOrEqual(2);
    const slotId = slotsRes.body.data[0].id as string;
    const secondSlotId = slotsRes.body.data[1].id as string;

    // 1. Unauthenticated / non-patient booking guards
    const anonRes = await request(app).post('/api/v1/appointments/reserve').send({ slotId });
    expect(anonRes.status).toBe(401);

    const docBookRes = await doctorAgent.post('/api/v1/appointments/reserve').send({ slotId });
    expect(docBookRes.status).toBe(403);

    // 2. Concurrent booking race on same slot -> exactly 1 succeeds (201) and 1 fails (409)
    const [raceA, raceB] = await Promise.all([
      patient1Agent.post('/api/v1/appointments/reserve').send({
        slotId,
        serviceId,
        reasonForVisit: 'Chest discomfort review',
      }),
      patient2Agent.post('/api/v1/appointments/reserve').send({
        slotId,
        reasonForVisit: 'Routine checkup',
      }),
    ]);

    const sortedByStatus = [raceA, raceB].sort((a, b) => a.status - b.status);
    const winnerRes = sortedByStatus[0]!;
    const loserRes = sortedByStatus[1]!;

    expect(winnerRes.status).toBe(201);
    expect(loserRes.status).toBe(409);
    expect(loserRes.body.error.code).toBe('SLOT_UNAVAILABLE');

    const winnerAppointmentId = winnerRes.body.data.id as string;
    expect(winnerRes.body.data.bookingReference).toMatch(/^HMS-\d{8}-[2-9A-HJ-NP-Z]{6}$/);
    expect(winnerRes.body.data.status).toBe('PENDING_PAYMENT');
    if (winnerRes === raceA) {
      expect(winnerRes.body.data.consultationFeePaise).toBe(85000);
    }

    const winnerAgent = winnerRes === raceA ? patient1Agent : patient2Agent;
    const loserAgent = winnerRes === raceA ? patient2Agent : patient1Agent;

    // Winner can read detail & history; loser cannot
    const detailRes = await winnerAgent.get(`/api/v1/appointments/${winnerAppointmentId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.history).toHaveLength(1);
    expect(detailRes.body.data.history[0].toStatus).toBe('PENDING_PAYMENT');

    const otherPatientDetail = await loserAgent.get(`/api/v1/appointments/${winnerAppointmentId}`);
    expect(otherPatientDetail.status).toBe(404);

    // Held slot should no longer appear in public slots
    const slotsWhileHeld = await request(app).get(
      `/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`,
    );
    expect(slotsWhileHeld.body.data.some((s: { id: string }) => s.id === slotId)).toBe(false);

    // 3. Releasing reservation restores slot to AVAILABLE so another patient can book it
    const releaseRes = await winnerAgent.post(`/api/v1/appointments/${winnerAppointmentId}/release`);
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.data.released).toBe(true);

    const rebookRes = await loserAgent.post('/api/v1/appointments/reserve').send({
      slotId,
      reasonForVisit: 'Booked after release',
    });
    expect(rebookRes.status).toBe(201);
    const expiredCandidateId = rebookRes.body.data.id as string;

    // 4. Expired hold reclamation when booking past TTL
    const pastTime = new Date(Date.now() - 60_000);
    await db('appointments')
      .where({ id: expiredCandidateId })
      .update({ reservation_expires_at: pastTime });
    await db('appointment_slots').where({ id: slotId }).update({ held_until: pastTime });

    const reclaimedRes = await winnerAgent.post('/api/v1/appointments/reserve').send({
      slotId,
      reasonForVisit: 'Reclaimed expired hold',
    });
    expect(reclaimedRes.status).toBe(201);

    const oldRow = await db('appointments').where({ id: expiredCandidateId }).first();
    expect(oldRow.status).toBe('EXPIRED');

    // 5. Batch expiry must NOT expire an appointment whose payment is AUTHORIZED
    const secondRes = await loserAgent.post('/api/v1/appointments/reserve').send({
      slotId: secondSlotId,
    });
    expect(secondRes.status).toBe(201);
    const protectedApptId = secondRes.body.data.id as string;

    await db('appointments').where({ id: protectedApptId }).update({ reservation_expires_at: pastTime });
    await db('appointment_slots').where({ id: secondSlotId }).update({ held_until: pastTime });
    await db('payments').insert({
      appointment_id: protectedApptId,
      patient_id: loserAgent === patient1Agent ? regPat1.body.data.patientProfile.id : regPat2.body.data.patientProfile.id,
      razorpay_order_id: `order_test_${suffix}`,
      amount_paise: 60000,
      currency: 'INR',
      status: 'AUTHORIZED',
    });

    await appointmentsService.releaseExpiredReservationsBatch(50);

    const protectedRowAfter = await db('appointments').where({ id: protectedApptId }).first();
    expect(protectedRowAfter.status).toBe('PENDING_PAYMENT');
  });
});
