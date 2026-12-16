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

const TEST_KEY_ID = 'rzp_test_hms_integration';
const TEST_KEY_SECRET = 'rzp_test_secret_hms_integration';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_hms_integration';

function signCheckout(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBody: string): string {
  return crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(Buffer.from(rawBody, 'utf8'))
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

describe('Razorpay Payment Integration (PostgreSQL + Raw Webhooks)', () => {
  it('verifies checkout payments, handles browser-closed & duplicate & out-of-order webhooks, reconciles uncertain payments, and processes idempotent refunds', async (ctx) => {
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

    let orderSeq = 0;
    let currentOrderAttempts = new Map<string, Array<Record<string, unknown>>>();

    vi.spyOn(defaultRazorpayGateway, 'createOrder').mockImplementation(async (input) => {
      orderSeq += 1;
      const id = `order_hms_${Date.now()}_${orderSeq}`;
      return {
        id,
        entity: 'order',
        amount: input.amountPaise,
        amount_paid: 0,
        amount_due: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        status: 'created',
      };
    });

    vi.spyOn(defaultRazorpayGateway, 'fetchOrderPayments').mockImplementation(async (orderId) => {
      return (currentOrderAttempts.get(orderId) ?? []) as never;
    });

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm8-${suffix}@hms.test`;
    const doctorEmail = `doc8-${suffix}@hms.test`;
    const patientEmail = `pat8-${suffix}@hms.test`;

    const adminHash = await hashPassword('AdminPass@123');
    await db('users').insert({
      email: adminEmail,
      password_hash: adminHash,
      role: 'ADMIN',
      is_active: true,
    });

    const doctorAgent = request.agent(app);
    const regDoc = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Meera Iyer ${suffix}`,
      email: doctorEmail,
      phone: `+9198${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC8-${suffix}`,
      clinicName: 'Arogya Heart Clinic',
      clinicAddress: '14 Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 50000,
    });
    expect(regDoc.status).toBe(201);
    const doctorId = regDoc.body.data.doctorProfile.id as string;
    const doctorSlug = regDoc.body.data.doctorProfile.slug as string;

    const patientAgent = request.agent(app);
    const regPat = await patientAgent.post('/api/v1/auth/register/patient').send({
      fullName: 'Payment Flow Patient',
      email: patientEmail,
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

    const targetDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 7);
    const targetDow = getDayOfWeekFromDateString(targetDate);

    await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '09:00',
      endTime: '12:00',
      slotDurationMins: 30,
      maxAppointments: 6,
    });

    const slotsRes = await request(app).get(`/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`);
    expect(slotsRes.body.data.length).toBeGreaterThanOrEqual(3);
    const slot1Id = slotsRes.body.data[0].id as string;
    const slot2Id = slotsRes.body.data[1].id as string;
    const slot3Id = slotsRes.body.data[2].id as string;

    // --- Scenario 1: Checkout Flow + Signature Verification + Idempotency + Refund ---
    const resv1 = await patientAgent.post('/api/v1/appointments/reserve').send({ slotId: slot1Id });
    expect(resv1.status).toBe(201);
    const appt1Id = resv1.body.data.id as string;

    const order1Res = await patientAgent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: appt1Id });
    expect(order1Res.status).toBe(201);
    expect(order1Res.body.data.amountPaise).toBe(50000);
    expect(order1Res.body.data.razorpayKeyId).toBe(TEST_KEY_ID);
    expect(JSON.stringify(order1Res.body)).not.toContain(TEST_KEY_SECRET);
    const order1Id = order1Res.body.data.razorpayOrderId as string;
    const payment1Id = order1Res.body.data.paymentId as string;

    // Idempotent order reuse when previous order is still CREATED
    const order1Repeat = await patientAgent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: appt1Id });
    expect(order1Repeat.body.data.razorpayOrderId).toBe(order1Id);

    const rzpPay1Id = `pay_hms_1_${suffix}`;

    // Invalid checkout signature must NOT confirm booking
    const badVerify = await patientAgent.post('/api/v1/payments/verify').send({
      appointmentId: appt1Id,
      razorpayOrderId: order1Id,
      razorpayPaymentId: rzpPay1Id,
      razorpaySignature: 'tampered_signature_hex',
    });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.error.code).toBe('INVALID_PAYMENT_SIGNATURE');

    const apptAfterBadVerify = await db('appointments').where({ id: appt1Id }).first();
    expect(apptAfterBadVerify.status).toBe('PENDING_PAYMENT');

    // Valid checkout signature + captured payment confirms appointment & slot BOOKED
    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
      id: rzpPay1Id,
      entity: 'payment',
      amount: 50000,
      currency: 'INR',
      status: 'captured',
      order_id: order1Id,
      method: 'upi',
      captured: true,
      error_code: null,
      error_description: null,
    });

    const goodVerify = await patientAgent.post('/api/v1/payments/verify').send({
      appointmentId: appt1Id,
      razorpayOrderId: order1Id,
      razorpayPaymentId: rzpPay1Id,
      razorpaySignature: signCheckout(order1Id, rzpPay1Id),
    });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.data.verified).toBe(true);
    expect(goodVerify.body.data.appointmentStatus).toBe('CONFIRMED');
    expect(goodVerify.body.data.paymentStatus).toBe('CAPTURED');
    expect(goodVerify.body.data.receiptNumber).toMatch(/^RCP-/);

    const slot1After = await db('appointment_slots').where({ id: slot1Id }).first();
    expect(slot1After.status).toBe('BOOKED');

    // Patient can access downloadable payment receipt
    const receiptRes = await patientAgent.get(`/api/v1/patients/me/payments/${payment1Id}/receipt`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.razorpayPaymentId).toBe(rzpPay1Id);

    // Out-of-order payment.failed webhook arriving AFTER capture MUST NOT regress status
    const lateFailPayload = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: rzpPay1Id,
            entity: 'payment',
            amount: 50000,
            currency: 'INR',
            status: 'failed',
            order_id: order1Id,
            method: 'upi',
            captured: false,
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'Delayed failure event',
          },
        },
      },
    });
    const lateFailWebhook = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_late_fail_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(lateFailPayload))
      .send(lateFailPayload);
    expect(lateFailWebhook.status).toBe(200);
    expect(lateFailWebhook.body.data.status).toBe('IGNORED');

    const pay1StillCaptured = await db('payments').where({ id: payment1Id }).first();
    expect(pay1StillCaptured.status).toBe('CAPTURED');

    // Refund: non-admin rejected (403); admin succeeds once and prevents duplicate full refund
    const patientRefundTry = await patientAgent
      .post(`/api/v1/payments/${payment1Id}/refund`)
      .send({ reason: 'Patient requested' });
    expect(patientRefundTry.status).toBe(403);

    vi.spyOn(defaultRazorpayGateway, 'initiateRefund').mockResolvedValueOnce({
      id: `rfnd_hms_${suffix}`,
      entity: 'refund',
      amount: 50000,
      currency: 'INR',
      payment_id: rzpPay1Id,
      status: 'processed',
    });

    const refundRes = await adminAgent
      .post(`/api/v1/payments/${payment1Id}/refund`)
      .send({ reason: 'Approved administrative cancellation refund' });
    expect(refundRes.status).toBe(201);
    expect(refundRes.body.data.status).toBe('PROCESSED');

    const duplicateRefundRes = await adminAgent
      .post(`/api/v1/payments/${payment1Id}/refund`)
      .send({ reason: 'Duplicate attempt' });
    expect(duplicateRefundRes.status).toBe(409);

    // --- Scenario 2: Browser Closes After Payment -> Invalid vs Valid Webhook + Duplicate Delivery ---
    const resv2 = await patientAgent.post('/api/v1/appointments/reserve').send({ slotId: slot2Id });
    const appt2Id = resv2.body.data.id as string;
    const order2Res = await patientAgent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: appt2Id });
    const order2Id = order2Res.body.data.razorpayOrderId as string;
    const rzpPay2Id = `pay_hms_2_${suffix}`;

    const capturePayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: rzpPay2Id,
            entity: 'payment',
            amount: 50000,
            currency: 'INR',
            status: 'captured',
            order_id: order2Id,
            method: 'card',
            captured: true,
            error_code: null,
            error_description: null,
          },
        },
      },
    });

    // Invalid webhook signature -> 400
    const badWebhook = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_cap_${suffix}`)
      .set('X-Razorpay-Signature', 'invalid_webhook_sig')
      .send(capturePayload);
    expect(badWebhook.status).toBe(400);

    // Valid webhook with SAME event id succeeds (attacker did not poison event id!)
    const goodWebhook = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_cap_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(capturePayload))
      .send(capturePayload);
    expect(goodWebhook.status).toBe(200);
    expect(goodWebhook.body.data.status).toBe('PROCESSED');

    const appt2After = await db('appointments').where({ id: appt2Id }).first();
    expect(appt2After.status).toBe('CONFIRMED');

    // Duplicate webhook event returns 200 duplicate=true idempotently
    const dupWebhook = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_cap_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(capturePayload))
      .send(capturePayload);
    expect(dupWebhook.status).toBe(200);
    expect(dupWebhook.body.data.duplicate).toBe(true);

    // --- Scenario 3: Authorized Payment Protection + Reconciliation ---
    const resv3 = await patientAgent.post('/api/v1/appointments/reserve').send({ slotId: slot3Id });
    const appt3Id = resv3.body.data.id as string;
    const order3Res = await patientAgent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: appt3Id });
    const order3Id = order3Res.body.data.razorpayOrderId as string;
    const rzpPay3Id = `pay_hms_3_${suffix}`;

    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
      id: rzpPay3Id,
      entity: 'payment',
      amount: 50000,
      currency: 'INR',
      status: 'authorized',
      order_id: order3Id,
      method: 'netbanking',
      captured: false,
      error_code: null,
      error_description: null,
    });

    const authVerify = await patientAgent.post('/api/v1/payments/verify').send({
      appointmentId: appt3Id,
      razorpayOrderId: order3Id,
      razorpayPaymentId: rzpPay3Id,
      razorpaySignature: signCheckout(order3Id, rzpPay3Id),
    });
    expect(authVerify.status).toBe(200);
    expect(authVerify.body.data.paymentStatus).toBe('AUTHORIZED');
    expect(authVerify.body.data.verified).toBe(false);

    // Must block creating a duplicate order while AUTHORIZED is uncertain
    currentOrderAttempts.set(order3Id, [
      {
        id: rzpPay3Id,
        amount: 50000,
        currency: 'INR',
        status: 'authorized',
        order_id: order3Id,
        method: 'netbanking',
        captured: false,
        error_code: null,
        error_description: null,
      },
    ]);
    const blockedRetryOrder = await patientAgent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: appt3Id });
    expect(blockedRetryOrder.status).toBe(409);
    expect(blockedRetryOrder.body.error.code).toBe('PAYMENT_RECONCILIATION_REQUIRED');

    // Now Razorpay finishes capture -> reconciliation confirms appointment!
    currentOrderAttempts.set(order3Id, [
      {
        id: rzpPay3Id,
        amount: 50000,
        currency: 'INR',
        status: 'captured',
        order_id: order3Id,
        method: 'netbanking',
        captured: true,
        error_code: null,
        error_description: null,
      },
    ]);
    const reconcileRes = await patientAgent
      .post(`/api/v1/payments/${appt3Id}/reconcile`)
      .send();
    expect(reconcileRes.status).toBe(200);
    expect(reconcileRes.body.data.paymentStatus).toBe('CAPTURED');
    expect(reconcileRes.body.data.appointmentStatus).toBe('CONFIRMED');
  });
});
