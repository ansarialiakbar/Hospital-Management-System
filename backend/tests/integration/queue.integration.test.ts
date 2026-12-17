import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { closeBookingExpiryQueue } from '../../src/modules/appointments/booking-expiry.queue';
import { closeNotificationQueue } from '../../src/modules/notifications/notifications.queue';
import { closePaymentReconciliationQueue } from '../../src/modules/payments/payment-reconciliation.queue';
import { defaultRazorpayGateway } from '../../src/modules/payments/razorpay.gateway';
import { hashPassword } from '../../src/utils/crypto';
import { addDaysToDateString, getDayOfWeekFromDateString } from '../../src/utils/timezone';

const TEST_KEY_ID = 'rzp_test_hms_queue';
const TEST_KEY_SECRET = 'rzp_test_secret_hms_queue';

function signCheckout(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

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
  await closePaymentReconciliationQueue();
  await closeBookingExpiryQueue();
  await closeNotificationQueue();
  await closeRedis();
  await closeDb();
});

describe('Queue Management & EWT Integration (PostgreSQL)', () => {
  it('assigns sequential unique tokens on confirmation, prevents concurrent active consults, handles pause/delay/next-patient, and enforces RBAC', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    vi.spyOn(defaultRazorpayGateway, 'getPublicConfig').mockReturnValue({
      keyId: TEST_KEY_ID,
      mode: 'test',
      isConfigured: true,
    });
    vi.spyOn(defaultRazorpayGateway, 'getKeySecret').mockReturnValue(TEST_KEY_SECRET);
    vi.spyOn(defaultRazorpayGateway, 'getWebhookSecret').mockReturnValue('whsec_queue_test');

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm10-${suffix}@hms.test`;
    const doctorEmail = `doc10-${suffix}@hms.test`;
    const patient1Email = `pat10a-${suffix}@hms.test`;
    const patient2Email = `pat10b-${suffix}@hms.test`;

    await db('users').insert({
      email: adminEmail,
      password_hash: await hashPassword('AdminPass@123'),
      role: 'ADMIN',
      is_active: true,
    });

    const doctorAgent = request.agent(app);
    const regDoc = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Priya Verma ${suffix}`,
      email: doctorEmail,
      phone: `+9196${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC10-${suffix}`,
      clinicName: 'Metro Care Clinic',
      clinicAddress: '55 Residency Rd',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 50000,
    });
    const doctorId = regDoc.body.data.doctorProfile.id as string;
    const doctorSlug = regDoc.body.data.doctorProfile.slug as string;

    const patient1Agent = request.agent(app);
    await patient1Agent.post('/api/v1/auth/register/patient').send({
      fullName: 'Queue Patient One',
      email: patient1Email,
      password: 'PatientPass@123',
    });

    const patient2Agent = request.agent(app);
    await patient2Agent.post('/api/v1/auth/register/patient').send({
      fullName: 'Queue Patient Two',
      email: patient2Email,
      password: 'PatientPass@123',
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({ email: adminEmail, password: 'AdminPass@123' });
    await adminAgent.patch(`/api/v1/admin/doctors/${doctorId}/approval`).send({ status: 'APPROVED' });

    const targetDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 10);
    const targetDow = getDayOfWeekFromDateString(targetDate);

    await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '09:00',
      endTime: '13:00',
      slotDurationMins: 30,
      maxAppointments: 6,
    });

    const slotsRes = await request(app).get(`/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`);
    const slot1Id = slotsRes.body.data[0].id as string;
    const slot2Id = slotsRes.body.data[1].id as string;
    const slot3Id = slotsRes.body.data[2].id as string;

    // Book & confirm 3 appointments sequentially
    const confirmBooking = async (agent: ReturnType<typeof request.agent>, slotId: string, idx: number) => {
      const r = await agent.post('/api/v1/appointments/reserve').send({ slotId });
      expect(r.status).toBe(201);
      const apptId = r.body.data.id as string;
      const orderId = `order_q_${suffix}_${idx}`;
      const payId = `pay_q_${suffix}_${idx}`;

      vi.spyOn(defaultRazorpayGateway, 'createOrder').mockResolvedValueOnce({
        id: orderId,
        entity: 'order',
        amount: 50000,
        amount_paid: 0,
        amount_due: 50000,
        currency: 'INR',
        receipt: r.body.data.bookingReference,
        status: 'created',
      });
      await agent.post('/api/v1/payments/create-order').send({ appointmentId: apptId });

      vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
        id: payId,
        entity: 'payment',
        amount: 50000,
        currency: 'INR',
        status: 'captured',
        order_id: orderId,
        method: 'upi',
        captured: true,
        error_code: null,
        error_description: null,
      });
      const v = await agent.post('/api/v1/payments/verify').send({
        appointmentId: apptId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payId,
        razorpaySignature: signCheckout(orderId, payId),
      });
      expect(v.status).toBe(200);
      return apptId;
    };

    const appt1Id = await confirmBooking(patient1Agent, slot1Id, 1);
    const appt2Id = await confirmBooking(patient2Agent, slot2Id, 2);
    const appt3Id = await confirmBooking(patient2Agent, slot3Id, 3);

    // RBAC guards
    expect((await patient1Agent.get('/api/v1/queue/doctor/today')).status).toBe(403);
    expect((await doctorAgent.get(`/api/v1/queue/patient/appointments/${appt1Id}`)).status).toBe(403);
    expect((await patient2Agent.get(`/api/v1/queue/patient/appointments/${appt1Id}`)).status).toBe(404);

    // Doctor views queue for targetDate -> sequential unique token numbers 1, 2, 3
    const docQueueRes = await doctorAgent.get(`/api/v1/queue/doctor/today?date=${targetDate}`);
    expect(docQueueRes.status).toBe(200);
    expect(docQueueRes.body.data.items.map((i: { queueNumber: number }) => i.queueNumber)).toEqual([
      1, 2, 3,
    ]);

    // Mark patient 1 arrived & start consultation
    const arrive1 = await doctorAgent
      .post(`/api/v1/queue/doctor/appointments/${appt1Id}/status`)
      .send({ status: 'ARRIVED' });
    expect(arrive1.status).toBe(200);

    const start1 = await doctorAgent
      .post(`/api/v1/queue/doctor/appointments/${appt1Id}/status`)
      .send({ status: 'IN_CONSULTATION' });
    expect(start1.status).toBe(200);
    expect(start1.body.data.state.currentServingToken).toBe(1);

    // Starting patient 2 while patient 1 is IN_CONSULTATION must be rejected
    const conflictStart2 = await doctorAgent
      .post(`/api/v1/queue/doctor/appointments/${appt2Id}/status`)
      .send({ status: 'IN_CONSULTATION' });
    expect(conflictStart2.status).toBe(409);
    expect(conflictStart2.body.error.code).toBe('CONSULTATION_ALREADY_ACTIVE');

    // Update delay & pause settings -> patient queue reflects pause/delay & notifies waiting patients
    const settingsRes = await doctorAgent.patch('/api/v1/queue/doctor/settings').send({
      queueDate: targetDate,
      estimatedConsultationMins: 20,
      delayMins: 10,
      isPaused: true,
      pauseReason: 'Emergency procedure',
    });
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.data.state.isPaused).toBe(true);
    expect(settingsRes.body.data.state.delayMins).toBe(10);

    const pat2Queue = await patient2Agent.get(`/api/v1/queue/patient/appointments/${appt2Id}`);
    expect(pat2Queue.status).toBe(200);
    expect(pat2Queue.body.data.queueNumber).toBe(2);
    expect(pat2Queue.body.data.patientsAhead).toBe(1);
    expect(pat2Queue.body.data.isQueuePaused).toBe(true);
    expect(pat2Queue.body.data.pauseReason).toBe('Emergency procedure');
    expect(pat2Queue.body.data.estimateDisclaimer).toMatch(/Estimated wait time only/i);

    const pat2Notifs = await patient2Agent.get('/api/v1/notifications');
    expect(
      (pat2Notifs.body.data.items as Array<{ eventType: string }>).some(
        (n) => n.eventType === 'APPOINTMENT_DELAYED',
      ),
    ).toBe(true);

    // Move to next patient -> completes appt1, starts appt2, and sends TURN_APPROACHING to appt3
    await doctorAgent.patch('/api/v1/queue/doctor/settings').send({
      queueDate: targetDate,
      isPaused: false,
      delayMins: 0,
    });
    const nextRes = await doctorAgent.post('/api/v1/queue/doctor/next').send({ queueDate: targetDate });
    expect(nextRes.status).toBe(200);
    expect(nextRes.body.data.completedAppointmentId).toBe(appt1Id);
    expect(nextRes.body.data.nextAppointmentId).toBe(appt2Id);
    expect(nextRes.body.data.snapshot.state.currentServingToken).toBe(2);

    const pat2NotifsAfterNext = await patient2Agent.get('/api/v1/notifications');
    expect(
      (pat2NotifsAfterNext.body.data.items as Array<{ eventType: string }>).some(
        (n) => n.eventType === 'TURN_APPROACHING',
      ),
    ).toBe(true);

    // Mark appt3 as NO_SHOW
    const noShowRes = await doctorAgent
      .post(`/api/v1/queue/doctor/appointments/${appt3Id}/status`)
      .send({ status: 'NO_SHOW' });
    expect(noShowRes.status).toBe(200);
    expect(noShowRes.body.data.summary.noShow).toBe(1);
  });
});
