import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { closeBookingExpiryQueue } from '../../src/modules/appointments/booking-expiry.queue';
import * as notificationsQueue from '../../src/modules/notifications/notifications.queue';
import { closePaymentReconciliationQueue } from '../../src/modules/payments/payment-reconciliation.queue';
import { defaultRazorpayGateway } from '../../src/modules/payments/razorpay.gateway';
import { AppError } from '../../src/utils/errors';
import { hashPassword } from '../../src/utils/crypto';
import { addDaysToDateString, getDayOfWeekFromDateString } from '../../src/utils/timezone';

const TEST_KEY_ID = 'rzp_test_p14_key';
const TEST_KEY_SECRET = 'rzp_test_p14_secret';
const TEST_WEBHOOK_SECRET = 'whsec_p14_secret';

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
  await notificationsQueue.closeNotificationQueue();
  await closeRedis();
  await closeDb();
});

describe('Phase 14 Failure, Recovery & Razorpay Edge-Case Scenarios (PostgreSQL)', () => {
  it('handles unavailable slots, network errors, failed/uncertain payments, delayed & out-of-order webhooks, refund failures, and notification failures safely', async (ctx) => {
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
    const orderMap = new Map<string, number>();
    const orderAttempts = new Map<string, Array<Record<string, unknown>>>();

    const createOrderSpy = vi.spyOn(defaultRazorpayGateway, 'createOrder');
    createOrderSpy.mockImplementation(async (input) => {
      orderSeq += 1;
      const id = `order_p14_${Date.now()}_${orderSeq}`;
      orderMap.set(id, input.amountPaise);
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

    vi.spyOn(defaultRazorpayGateway, 'fetchOrderPayments').mockImplementation(
      async (orderId) => (orderAttempts.get(orderId) ?? []) as never,
    );
    vi.spyOn(defaultRazorpayGateway, 'fetchPaymentRefunds').mockResolvedValue([]);

    const app = createApp();
    const suffix = Date.now();

    const adminEmail = `adm14-${suffix}@hms.test`;
    await db('users').insert({
      email: adminEmail,
      password_hash: await hashPassword('AdminPass@123'),
      role: 'ADMIN',
      is_active: true,
    });
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: adminEmail,
      password: 'AdminPass@123',
    });

    const doctorAgent = request.agent(app);
    const regDoc = await doctorAgent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Arjun Verma ${suffix}`,
      email: `doc14-${suffix}@hms.test`,
      phone: `+9196${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC14-${suffix}`,
      clinicName: 'Resilience Health Center',
      clinicAddress: '77 Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 50000,
    });
    expect(regDoc.status).toBe(201);
    const doctorId = regDoc.body.data.doctorProfile.id as string;
    const doctorSlug = regDoc.body.data.doctorProfile.slug as string;
    await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });

    const pat1Agent = request.agent(app);
    await pat1Agent.post('/api/v1/auth/register/patient').send({
      fullName: `Scenario Patient 1 ${suffix}`,
      email: `pat14a-${suffix}@hms.test`,
      password: 'PatientPass@123',
    });

    const pat2Agent = request.agent(app);
    await pat2Agent.post('/api/v1/auth/register/patient').send({
      fullName: `Scenario Patient 2 ${suffix}`,
      email: `pat14b-${suffix}@hms.test`,
      password: 'PatientPass@123',
    });

    const targetDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 9);
    const targetDow = getDayOfWeekFromDateString(targetDate);
    await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'WEEKLY_RECURRING',
      dayOfWeek: targetDow,
      startTime: '09:00',
      endTime: '13:00',
      slotDurationMins: 30,
      maxAppointments: 8,
    });
    const slotsRes = await request(app).get(`/api/v1/doctors/${doctorSlug}/slots?date=${targetDate}`);
    expect(slotsRes.body.data.length).toBeGreaterThanOrEqual(5);
    const [sBlockedId, sFailId, sContentionId, sLateUnclaimedId, sRefundFailId] = slotsRes.body.data.map(
      (s: { id: string }) => s.id,
    ) as string[];

    // 1. Selecting an unavailable (BLOCKED) slot must fail with 409 SLOT_UNAVAILABLE
    await doctorAgent.patch(`/api/v1/availability/slots/${sBlockedId}`).send({ status: 'BLOCKED' });
    const blockedRes = await pat1Agent.post('/api/v1/appointments/reserve').send({ slotId: sBlockedId });
    expect(blockedRes.status).toBe(409);
    expect(blockedRes.body.error.code).toBe('SLOT_UNAVAILABLE');

    // 2. Network error during createOrder leaves booking PENDING_PAYMENT cleanly, then retry works;
    //    Failed payment does NOT confirm appointment and allows a clean new order attempt.
    const rFail = await pat1Agent.post('/api/v1/appointments/reserve').send({ slotId: sFailId });
    expect(rFail.status).toBe(201);
    const apptFailId = rFail.body.data.id as string;

    createOrderSpy.mockRejectedValueOnce(
      new AppError(502, 'RAZORPAY_API_ERROR', 'Razorpay timeout during order creation'),
    );
    const netErrOrder = await pat1Agent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: apptFailId });
    expect(netErrOrder.status).toBe(502);

    const firstOrderRes = await pat1Agent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: apptFailId });
    expect(firstOrderRes.status).toBe(201);
    const firstOrderId = firstOrderRes.body.data.razorpayOrderId as string;

    // Report checkout failure -> payment FAILED, appointment remains PENDING_PAYMENT
    const failReport = await pat1Agent.post('/api/v1/payments/failure').send({
      appointmentId: apptFailId,
      razorpayOrderId: firstOrderId,
      code: 'BAD_REQUEST_ERROR',
      description: 'Insufficient funds',
    });
    expect(failReport.status).toBe(200);
    expect(failReport.body.data.paymentStatus).toBe('FAILED');
    expect(failReport.body.data.appointmentStatus).toBe('PENDING_PAYMENT');

    const apptStillUnconfirmed = await db('appointments').where({ id: apptFailId }).first();
    expect(apptStillUnconfirmed.status).toBe('PENDING_PAYMENT');

    // Retry creates a brand-new order; simulate frontend /verify callback failing but Razorpay captured -> reconcile confirms booking!
    const retryOrderRes = await pat1Agent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: apptFailId });
    expect(retryOrderRes.status).toBe(201);
    const retryOrderId = retryOrderRes.body.data.razorpayOrderId as string;
    expect(retryOrderId).not.toBe(firstOrderId);

    const payRetryId = `pay_p14_retry_${suffix}`;
    orderAttempts.set(retryOrderId, [
      {
        id: payRetryId,
        amount: 50000,
        currency: 'INR',
        status: 'captured',
        order_id: retryOrderId,
        method: 'upi',
        captured: true,
        error_code: null,
        error_description: null,
      },
    ]);

    // Notification queue outage MUST NOT prevent confirmation
    vi.spyOn(notificationsQueue, 'dispatchNotificationJob').mockRejectedValue(
      new Error('Redis queue temporarily unreachable'),
    );

    const reconcileSuccess = await pat1Agent
      .post(`/api/v1/payments/${apptFailId}/reconcile`)
      .send();
    expect(reconcileSuccess.status).toBe(200);
    expect(reconcileSuccess.body.data.paymentStatus).toBe('CAPTURED');
    expect(reconcileSuccess.body.data.appointmentStatus).toBe('CONFIRMED');

    // 3. One payment cannot confirm multiple appointments (cross-order payment reuse blocked!)
    const rSecond = await pat1Agent.post('/api/v1/appointments/reserve').send({ slotId: sLateUnclaimedId });
    const apptSecondId = rSecond.body.data.id as string;
    const secondOrderRes = await pat1Agent
      .post('/api/v1/payments/create-order')
      .send({ appointmentId: apptSecondId });
    const secondOrderId = secondOrderRes.body.data.razorpayOrderId as string;

    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
      id: payRetryId,
      entity: 'payment',
      amount: 50000,
      currency: 'INR',
      status: 'captured',
      order_id: retryOrderId, // belongs to apptFailId, NOT secondOrderId!
      method: 'upi',
      captured: true,
      error_code: null,
      error_description: null,
    });
    const crossPayVerify = await pat1Agent.post('/api/v1/payments/verify').send({
      appointmentId: apptSecondId,
      razorpayOrderId: secondOrderId,
      razorpayPaymentId: payRetryId,
      razorpaySignature: signCheckout(secondOrderId, payRetryId),
    });
    expect(crossPayVerify.status).toBe(409);
    expect(crossPayVerify.body.error.code).toBe('PAYMENT_ORDER_MISMATCH');

    // 4a. Delayed webhook AFTER hold expired & slot claimed by Patient 2 -> NEVER assigns same slot to two bookings!
    const rLateTaken = await pat1Agent.post('/api/v1/appointments/reserve').send({ slotId: sContentionId });
    const apptLateTakenId = rLateTaken.body.data.id as string;
    const orderLateTaken = (
      await pat1Agent.post('/api/v1/payments/create-order').send({ appointmentId: apptLateTakenId })
    ).body.data.razorpayOrderId as string;

    // Expire Patient 1's hold and let Patient 2 reserve & confirm sContentionId
    const expiredTime = new Date(Date.now() - 60_000);
    await db('appointments').where({ id: apptLateTakenId }).update({ reservation_expires_at: expiredTime });
    await db('appointment_slots').where({ id: sContentionId }).update({ held_until: expiredTime });

    const rPat2 = await pat2Agent.post('/api/v1/appointments/reserve').send({ slotId: sContentionId });
    expect(rPat2.status).toBe(201);
    const apptPat2Id = rPat2.body.data.id as string;
    const orderPat2 = (
      await pat2Agent.post('/api/v1/payments/create-order').send({ appointmentId: apptPat2Id })
    ).body.data.razorpayOrderId as string;
    const payPat2Id = `pay_p14_pat2_${suffix}`;
    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
      id: payPat2Id,
      entity: 'payment',
      amount: 50000,
      currency: 'INR',
      status: 'captured',
      order_id: orderPat2,
      method: 'upi',
      captured: true,
      error_code: null,
      error_description: null,
    });
    const pat2Verify = await pat2Agent.post('/api/v1/payments/verify').send({
      appointmentId: apptPat2Id,
      razorpayOrderId: orderPat2,
      razorpayPaymentId: payPat2Id,
      razorpaySignature: signCheckout(orderPat2, payPat2Id),
    });
    expect(pat2Verify.status).toBe(200);
    expect(pat2Verify.body.data.appointmentStatus).toBe('CONFIRMED');

    // Now delayed payment.captured webhook arrives for Patient 1's EXPIRED booking on sContentionId
    const delayedContentionBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_p14_late_taken_${suffix}`,
            entity: 'payment',
            amount: 50000,
            currency: 'INR',
            status: 'captured',
            order_id: orderLateTaken,
            method: 'card',
            captured: true,
          },
        },
      },
    });
    const delayedContentionRes = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_late_taken_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(delayedContentionBody))
      .send(delayedContentionBody);
    expect(delayedContentionRes.status).toBe(200);

    // Patient 1 remains EXPIRED, Patient 2 remains the sole CONFIRMED appointment on sContentionId!
    const apptLateTakenRow = await db('appointments').where({ id: apptLateTakenId }).first();
    expect(apptLateTakenRow.status).toBe('EXPIRED');
    const confirmedOnSlot = await db('appointments')
      .where({ slot_id: sContentionId, status: 'CONFIRMED' })
      .select('id');
    expect(confirmedOnSlot).toHaveLength(1);
    expect(confirmedOnSlot[0].id).toBe(apptPat2Id);

    // 4b. Delayed webhook AFTER hold expired when slot is STILL AVAILABLE -> safely confirms Patient 1!
    await db('appointments').where({ id: apptSecondId }).update({
      status: 'EXPIRED',
      reservation_expires_at: expiredTime,
    });
    await db('appointment_slots').where({ id: sLateUnclaimedId }).update({
      status: 'AVAILABLE',
      held_until: null,
      held_by_patient_id: null,
    });
    const delayedFreeBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_p14_late_free_${suffix}`,
            entity: 'payment',
            amount: 50000,
            currency: 'INR',
            status: 'captured',
            order_id: secondOrderId,
            method: 'upi',
            captured: true,
          },
        },
      },
    });
    const delayedFreeRes = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_late_free_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(delayedFreeBody))
      .send(delayedFreeBody);
    expect(delayedFreeRes.status).toBe(200);
    const apptSecondAfter = await db('appointments').where({ id: apptSecondId }).first();
    expect(apptSecondAfter.status).toBe('CONFIRMED');

    // Out-of-order payment.authorized arriving AFTER capture -> IGNORED without regressing CAPTURED
    const lateAuthBody = JSON.stringify({
      event: 'payment.authorized',
      payload: {
        payment: {
          entity: {
            id: `pay_p14_late_free_${suffix}`,
            entity: 'payment',
            amount: 50000,
            currency: 'INR',
            status: 'authorized',
            order_id: secondOrderId,
            method: 'upi',
            captured: false,
          },
        },
      },
    });
    const lateAuthRes = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_late_auth_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(lateAuthBody))
      .send(lateAuthBody);
    expect(lateAuthRes.status).toBe(200);
    expect(lateAuthRes.body.data.status).toBe('IGNORED');

    // 5. Refund failure -> reverts REFUND_PENDING -> CAPTURED so retry works + out-of-order refund.created does not regress PROCESSED
    const rRefundFail = await pat1Agent.post('/api/v1/appointments/reserve').send({ slotId: sRefundFailId });
    const apptRefundFailId = rRefundFail.body.data.id as string;
    const refundOrderId = (
      await pat1Agent.post('/api/v1/payments/create-order').send({ appointmentId: apptRefundFailId })
    ).body.data.razorpayOrderId as string;
    const rzpPayRefundFailId = `pay_p14_rfnd_${suffix}`;
    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockResolvedValueOnce({
      id: rzpPayRefundFailId,
      entity: 'payment',
      amount: 50000,
      currency: 'INR',
      status: 'captured',
      order_id: refundOrderId,
      method: 'upi',
      captured: true,
      error_code: null,
      error_description: null,
    });
    const verifyRfnd = await pat1Agent.post('/api/v1/payments/verify').send({
      appointmentId: apptRefundFailId,
      razorpayOrderId: refundOrderId,
      razorpayPaymentId: rzpPayRefundFailId,
      razorpaySignature: signCheckout(refundOrderId, rzpPayRefundFailId),
    });
    const payRefundFailDbId = verifyRfnd.body.data.paymentId as string;

    const initiateRefundSpy = vi.spyOn(defaultRazorpayGateway, 'initiateRefund');
    initiateRefundSpy.mockResolvedValueOnce({
      id: `rfnd_fail_1_${suffix}`,
      entity: 'refund',
      amount: 50000,
      currency: 'INR',
      payment_id: rzpPayRefundFailId,
      status: 'pending',
    });

    const pendingRefundRes = await adminAgent
      .post(`/api/v1/payments/${payRefundFailDbId}/refund`)
      .send({ reason: 'Initial refund attempt' });
    expect(pendingRefundRes.status).toBe(201);
    expect(pendingRefundRes.body.data.status).toBe('INITIATED');

    // Webhook refund.failed -> refund FAILED, payment reverts cleanly to CAPTURED
    const refundFailBody = JSON.stringify({
      event: 'refund.failed',
      payload: {
        refund: {
          entity: {
            id: `rfnd_fail_1_${suffix}`,
            amount: 50000,
            payment_id: rzpPayRefundFailId,
            status: 'failed',
          },
        },
      },
    });
    await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_rfnd_fail_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(refundFailBody))
      .send(refundFailBody);

    const payReverted = await db('payments').where({ id: payRefundFailDbId }).first();
    expect(payReverted.status).toBe('CAPTURED');

    // Admin retries refund -> PROCESSED
    initiateRefundSpy.mockResolvedValueOnce({
      id: `rfnd_retry_2_${suffix}`,
      entity: 'refund',
      amount: 50000,
      currency: 'INR',
      payment_id: rzpPayRefundFailId,
      status: 'processed',
    });
    const retryRefundRes = await adminAgent
      .post(`/api/v1/payments/${payRefundFailDbId}/refund`)
      .send({ reason: 'Retry after gateway refund failure' });
    expect(retryRefundRes.status).toBe(201);
    expect(retryRefundRes.body.data.status).toBe('PROCESSED');

    // Out-of-order refund.created arriving AFTER refund.processed MUST NOT regress status
    const lateRefundCreatedBody = JSON.stringify({
      event: 'refund.created',
      payload: {
        refund: {
          entity: {
            id: `rfnd_retry_2_${suffix}`,
            amount: 50000,
            payment_id: rzpPayRefundFailId,
            status: 'pending',
          },
        },
      },
    });
    const lateRefundRes = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Event-Id', `evt_rfnd_late_${suffix}`)
      .set('X-Razorpay-Signature', signWebhook(lateRefundCreatedBody))
      .send(lateRefundCreatedBody);
    expect(lateRefundRes.status).toBe(200);
    expect(lateRefundRes.body.data.status).toBe('IGNORED');

    const refundFinalRow = await db('refunds')
      .where({ razorpay_refund_id: `rfnd_retry_2_${suffix}` })
      .first();
    expect(refundFinalRow.status).toBe('PROCESSED');
  });
});
