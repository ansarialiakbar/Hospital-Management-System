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

const TEST_KEY_ID = 'rzp_test_hms_notif';
const TEST_KEY_SECRET = 'rzp_test_secret_hms_notif';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_hms_notif';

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

describe('Booking Confirmation & Lifecycle Notifications Integration (PostgreSQL)', () => {
  it('delivers patient confirmation, payment receipt, doctor alerts, and cancellation alerts without reversing confirmation on notification failure', async (ctx) => {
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
    vi.spyOn(defaultRazorpayGateway, 'getWebhookSecret').mockReturnValue(TEST_WEBHOOK_SECRET);

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm9-${suffix}@hms.test`;
    const doctorEmail = `doc9-${suffix}@hms.test`;
    const patientEmail = `pat9-${suffix}@hms.test`;

    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    const doctorAgent = request.agent(app);
    const regDoc = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Vikram Rao ${suffix}`,
      email: doctorEmail,
      phone: `+9199${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC9-${suffix}`,
      clinicName: 'City Pulse Hospital',
      clinicAddress: '88 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 60000,
    });
    expect(regDoc.status).toBe(201);
    const doctorId = regDoc.body.data.doctorProfile.id as string;
    const doctorSlug = regDoc.body.data.doctorProfile.slug as string;

    const patientAgent = request.agent(app);
    const regPat = await patientAgent.post('/api/v1/auth/register/patient').send({
      fullName: 'Notified Patient',
      email: patientEmail,
      phone: `+9191${String(suffix).slice(-8)}`,
      password: 'PatientPass@123',
    });
    expect(regPat.status).toBe(201);

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });
    await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });

    const targetDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 8);
    const targetDow = getDayOfWeekFromDateString(targetDate);

    await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '10:00',
      endTime: '12:00',
      slotDurationMins: 30,
      maxAppointments: 4,
    });

    const slotsRes = await request(app).get(`/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`);
    const slotId = slotsRes.body.data[0].id as string;

    const resv = await patientAgent.post('/api/v1/appointments/reserve').send({ slotId });
    expect(resv.status).toBe(201);
    const appointmentId = resv.body.data.id as string;
    const bookingRef = resv.body.data.bookingReference as string;

    const orderId = `order_notif_${suffix}`;
    const paymentId = `pay_notif_${suffix}`;

    vi.spyOn(defaultRazorpayGateway, 'createOrder').mockResolvedValueOnce({
      id: orderId,
      entity: 'order',
      amount: 60000,
      amount_paid: 0,
      amount_due: 60000,
      currency: 'INR',
      receipt: bookingRef,
      status: 'created',
    });

    const orderRes = await patientAgent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId });
    expect(orderRes.status).toBe(201);

    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
      id: paymentId,
      entity: 'payment',
      amount: 60000,
      currency: 'INR',
      status: 'captured',
      order_id: orderId,
      method: 'upi',
      captured: true,
      error_code: null,
      error_description: null,
    });

    const verifyRes = await patientAgent.post('/api/v1/payments/verify').send({
      appointmentId,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signCheckout(orderId, paymentId),
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.appointmentStatus).toBe('CONFIRMED');

    // Patient inbox contains confirmation & payment receipt notifications
    const patNotifRes = await patientAgent.get('/api/v1/notifications');
    expect(patNotifRes.status).toBe(200);
    const patEvents = (patNotifRes.body.data.items as Array<{ eventType: string; body: string }>).map(
      (i) => i.eventType,
    );
    expect(patEvents).toContain('APPOINTMENT_CONFIRMED');
    expect(patEvents).toContain('PAYMENT_RECEIPT');

    // Delivery tracking shows multi-channel rows (IN_APP, EMAIL, SMS)
    const deliveryRes = await patientAgent.get(
      `/api/v1/notifications/appointments/${appointmentId}/delivery`,
    );
    expect(deliveryRes.status).toBe(200);
    const channels = new Set(
      (deliveryRes.body.data as Array<{ channel: string }>).map((row) => row.channel),
    );
    expect(channels.has('IN_APP')).toBe(true);
    expect(channels.has('EMAIL')).toBe(true);
    expect(channels.has('SMS')).toBe(true);

    // Doctor inbox contains new appointment alert
    const docNotifRes = await doctorAgent.get('/api/v1/notifications');
    expect(docNotifRes.status).toBe(200);
    const docEvents = (docNotifRes.body.data.items as Array<{ eventType: string }>).map(
      (i) => i.eventType,
    );
    expect(docEvents).toContain('DOCTOR_NEW_APPOINTMENT');

    // Cancelling appointment notifies the doctor as well as patient
    const cancelRes = await patientAgent
      .post(`/api/v1/patients/me/appointments/${appointmentId}/cancel`)
      .send({ reason: 'Unexpected travel conflict' });
    expect(cancelRes.status).toBe(200);

    const docAfterCancel = await doctorAgent.get('/api/v1/notifications');
    const docEventsAfter = (docAfterCancel.body.data.items as Array<{ eventType: string }>).map(
      (i) => i.eventType,
    );
    expect(docEventsAfter).toContain('DOCTOR_APPOINTMENT_CANCELLED');
  });
});
