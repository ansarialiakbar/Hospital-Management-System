import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { closeDb, db } from '../../src/config/db';
import { closeRedis } from '../../src/config/redis';
import { hashPassword } from '../../src/utils/crypto';
import { addDaysToDateString } from '../../src/utils/timezone';
import { closeBookingExpiryQueue } from '../../src/modules/appointments/booking-expiry.queue';
import { closeNotificationQueue } from '../../src/modules/notifications/notifications.queue';
import { closePaymentReconciliationQueue } from '../../src/modules/payments/payment-reconciliation.queue';
import { defaultRazorpayGateway } from '../../src/modules/payments/razorpay.gateway';

const TEST_KEY_ID = 'rzp_test_phase11_key';
const TEST_KEY_SECRET = 'rzp_test_phase11_secret';
const TEST_WEBHOOK_SECRET = 'whsec_phase11_secret';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await db.raw('SELECT 1');
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

describe('Appointment Cancellation, Rescheduling & Refunds Lifecycle Integration (PostgreSQL)', () => {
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

  it('enforces cancellation policies, Razorpay refunds, doctor cancel/reschedule, duplicate-refund guards, and audit trails', async (ctx) => {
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
    let refundSeq = 0;
    const createdOrders = new Map<string, number>();
    const paymentOrderMap = new Map<string, string>();
    const initiatedRefundCalls: Array<{ paymentId: string; amountPaise: number }> = [];

    vi.spyOn(defaultRazorpayGateway, 'createOrder').mockImplementation(async (input) => {
      orderSeq += 1;
      const id = `order_p11_${Date.now()}_${orderSeq}`;
      createdOrders.set(id, input.amountPaise);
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

    vi.spyOn(defaultRazorpayGateway, 'fetchOrderPayments').mockResolvedValue([]);
    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockImplementation(async (paymentId) => {
      const orderId = paymentOrderMap.get(paymentId) ?? null;
      const amount = orderId ? (createdOrders.get(orderId) ?? 60000) : 60000;
      return {
        id: paymentId,
        entity: 'payment',
        amount,
        currency: 'INR',
        status: 'captured',
        order_id: orderId,
        method: 'upi',
        captured: true,
        error_code: null,
        error_description: null,
      };
    });
    vi.spyOn(defaultRazorpayGateway, 'fetchPaymentRefunds').mockResolvedValue([]);
    vi.spyOn(defaultRazorpayGateway, 'initiateRefund').mockImplementation(async (input) => {
      refundSeq += 1;
      initiatedRefundCalls.push({ paymentId: input.paymentId, amountPaise: input.amountPaise });
      return {
        id: `rfnd_p11_${Date.now()}_${refundSeq}`,
        entity: 'refund',
        amount: input.amountPaise,
        currency: 'INR',
        payment_id: input.paymentId,
        status: refundSeq === 1 ? 'processed' : 'pending',
        notes: input.notes,
      };
    });

    const app = createApp();
    const suffix = Date.now();

    const adminEmail = `adm11-${suffix}@hms.test`;
    await db('users').insert({
      email: adminEmail,
      password_hash: await hashPassword('AdminPass@123'),
      role: 'ADMIN',
      is_active: true,
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({ email: adminEmail, password: 'AdminPass@123' });

    const doc1Agent = request.agent(app);
    const regDoc1 = await doc1Agent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Priya Nair ${suffix}`,
      email: `doc11a-${suffix}@hms.test`,
      phone: `+9191${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC11A-${suffix}`,
      clinicName: 'Lifecycle Care Clinic',
      clinicAddress: '22 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 60000,
    });
    expect(regDoc1.status).toBe(201);
    const doc1Id = regDoc1.body.data.doctorProfile.id as string;
    await adminAgent.patch(`/api/v1/admin/doctors/${doc1Id}/approval`).send({ status: 'APPROVED' });

    const doc2Agent = request.agent(app);
    const regDoc2 = await doc2Agent.post('/api/v1/auth/register/doctor').send({
      fullName: `Dr. Other Doctor ${suffix}`,
      email: `doc11b-${suffix}@hms.test`,
      phone: `+9192${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC11B-${suffix}`,
      clinicName: 'Other Clinic',
      clinicAddress: '99 Other St',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 40000,
    });
    expect(regDoc2.status).toBe(201);
    const doc2Id = regDoc2.body.data.doctorProfile.id as string;
    await adminAgent.patch(`/api/v1/admin/doctors/${doc2Id}/approval`).send({ status: 'APPROVED' });

    const patientAgent = request.agent(app);
    const regPat = await patientAgent.post('/api/v1/auth/register/patient').send({
      fullName: 'Lifecycle Test Patient',
      email: `pat11-${suffix}@hms.test`,
      phone: `+9193${String(suffix).slice(-8)}`,
      password: 'PatientPass@123',
    });
    expect(regPat.status).toBe(201);

    // Create two upcoming clinic sessions (> 3 days out so >= 24h full refund applies)
    const day1 = addDaysToDateString(new Date().toISOString().slice(0, 10), 4);
    const day2 = addDaysToDateString(new Date().toISOString().slice(0, 10), 6);

    const rule1 = await doc1Agent.post('/api/v1/availability').send({
      scheduleType: 'EXTRA_HOURS',
      specificDate: day1,
      startTime: '09:00',
      endTime: '12:00',
    });
    expect(rule1.status).toBe(201);
    const avail1Id = rule1.body.data.rule.id as string;

    const rule2 = await doc1Agent.post('/api/v1/availability').send({
      scheduleType: 'EXTRA_HOURS',
      specificDate: day2,
      startTime: '14:00',
      endTime: '17:00',
    });
    expect(rule2.status).toBe(201);
    const avail2Id = rule2.body.data.rule.id as string;

    const payAndConfirm = async (availabilityId: string, appointmentDate: string, payId: string) => {
      const reserve = await patientAgent.post('/api/v1/appointments/reserve').send({
        doctorId: doc1Id,
        availabilityId,
        appointmentDate,
        reasonForVisit: 'Consultation',
      });
      expect(reserve.status).toBe(201);
      const apptId = reserve.body.data.id as string;

      const order = await patientAgent.post('/api/v1/payments/create-order').send({ appointmentId: apptId });
      expect(order.status).toBe(201);
      const orderId = order.body.data.razorpayOrderId as string;
      const paymentId = order.body.data.paymentId as string;
      paymentOrderMap.set(payId, orderId);
      const sig = crypto
        .createHmac('sha256', TEST_KEY_SECRET)
        .update(`${orderId}|${payId}`)
        .digest('hex');

      const verify = await patientAgent.post('/api/v1/payments/verify').send({
        appointmentId: apptId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payId,
        razorpaySignature: sig,
      });
      expect(verify.status).toBe(200);
      return { apptId, paymentId };
    };

    // Scenario A: Patient cancellation preview + >=24h full refund + automatic Razorpay refund execution + audit trail
    const apptA = await payAndConfirm(avail1Id, day1, `pay_p11_a_${suffix}`);

    const previewRes = await patientAgent.get(
      `/api/v1/patients/me/appointments/${apptA.apptId}/cancellation-preview`,
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.refundPercentage).toBe(100);
    expect(previewRes.body.data.refundAmountPaise).toBe(60000);
    expect(previewRes.body.data.slotWillBeReleased).toBe(true);

    const patCancelRes = await patientAgent
      .post(`/api/v1/patients/me/appointments/${apptA.apptId}/cancel`)
      .send({ reason: 'Travel plans changed' });
    expect(patCancelRes.status).toBe(200);
    expect(patCancelRes.body.data.status).toBe('CANCELLED_BY_PATIENT');
    expect(patCancelRes.body.data.refundAmountPaise).toBe(60000);
    expect(patCancelRes.body.data.refundStatus).toBe('PROCESSED');
    expect(patCancelRes.body.data.razorpayRefundId).toMatch(/^rfnd_p11_/);
    expect(initiatedRefundCalls).toHaveLength(1);

    // Duplicate refund must be prevented
    const dupRefund = await adminAgent
      .post(`/api/v1/payments/${apptA.paymentId}/refund`)
      .send({ reason: 'Duplicate check' });
    expect(dupRefund.status).toBe(409);

    // Verify slot was released back to AVAILABLE and payment marked REFUNDED
    const apptARow = await db('appointments').where({ id: apptA.apptId }).first();
    const slotARow = await db('appointment_slots').where({ id: apptARow.slot_id }).first();
    expect(slotARow.status).toBe('AVAILABLE');

    const patPaymentsRes = await patientAgent.get('/api/v1/patients/me/payments');
    expect(patPaymentsRes.status).toBe(200);
    const payItemA = patPaymentsRes.body.data.items.find(
      (p: { id: string }) => p.id === apptA.paymentId,
    );
    expect(payItemA.status).toBe('REFUNDED');
    expect(payItemA.refunds).toHaveLength(1);
    expect(payItemA.refunds[0].razorpayRefundId).toMatch(/^rfnd_p11_/);

    // Scenario B: Patient < 4h cancellation retains slot (NO_REFUND) and blocks < 4h reschedule loophole
    const apptB = await payAndConfirm(avail1Id, day1, `pay_p11_b_${suffix}`);
    const nearStart = new Date(Date.now() + 90 * 60 * 1000);
    const nearEnd = new Date(nearStart.getTime() + 2 * 3600 * 1000);
    await db('appointments').where({ id: apptB.apptId }).update({
      scheduled_start_utc: nearStart,
      scheduled_end_utc: nearEnd,
    });

    const lateReschedule = await patientAgent
      .post(`/api/v1/patients/me/appointments/${apptB.apptId}/reschedule`)
      .send({
        newAvailabilityId: avail2Id,
        newDate: day2,
        reason: 'Trying to move late',
      });
    expect(lateReschedule.status).toBe(400);
    expect(lateReschedule.body.error.code).toBe('RESCHEDULE_CUTOFF_PASSED');

    const lateCancel = await patientAgent
      .post(`/api/v1/patients/me/appointments/${apptB.apptId}/cancel`)
      .send({ reason: 'Last minute conflict' });
    expect(lateCancel.status).toBe(200);
    expect(lateCancel.body.data.refundTier).toBe('NO_REFUND');
    expect(lateCancel.body.data.refundAmountPaise).toBe(0);
    // Paid slot MUST NOT be released when policy gives NO_REFUND
    const apptBRow = await db('appointments').where({ id: apptB.apptId }).first();
    const slotBRow = await db('appointment_slots').where({ id: apptBRow.slot_id }).first();
    expect(slotBRow.status).toBe('BOOKED');

    // Scenario C: Doctor Reschedule + RBAC isolation + Doctor Cancellation with 100% refund + webhook refund.processed
    const apptC = await payAndConfirm(avail1Id, day1, `pay_p11_c_${suffix}`);

    // Cross-doctor isolation check
    const crossDocCancel = await doc2Agent
      .post(`/api/v1/doctor/appointments/${apptC.apptId}/cancel`)
      .send({ reason: 'Unauthorized' });
    expect(crossDocCancel.status).toBe(404);

    const docReschedule = await doc1Agent
      .post(`/api/v1/doctor/appointments/${apptC.apptId}/reschedule`)
      .send({
        newAvailabilityId: avail2Id,
        newDate: day2,
        reason: 'Doctor shifted OPD to afternoon',
      });
    expect(docReschedule.status).toBe(200);
    expect(docReschedule.body.data.appointmentDate).toBe(day2);

    const docCancel = await doc1Agent
      .post(`/api/v1/doctor/appointments/${apptC.apptId}/cancel`)
      .send({ reason: 'Emergency surgery called' });
    expect(docCancel.status).toBe(200);
    expect(docCancel.body.data.status).toBe('CANCELLED_BY_DOCTOR');
    expect(docCancel.body.data.refundAmountPaise).toBe(60000);
    expect(docCancel.body.data.refundStatus).toBe('INITIATED');

    const rzpRefundIdC = docCancel.body.data.razorpayRefundId as string;
    expect(rzpRefundIdC).toMatch(/^rfnd_p11_/);

    // Webhook refund.processed updates refund and payment status + sends REFUND_PROCESSED notification
    const webhookBody = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: rzpRefundIdC,
            amount: 60000,
            payment_id: `pay_p11_c_${suffix}`,
            status: 'processed',
          },
        },
      },
    });
    const webhookSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(webhookBody)
      .digest('hex');

    const webhookRes = await request(app)
      .post('/api/v1/payments/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', webhookSig)
      .set('x-razorpay-event-id', `evt_refund_proc_${suffix}`)
      .send(webhookBody);
    expect(webhookRes.status).toBe(200);

    const payCRow = await db('payments').where({ id: apptC.paymentId }).first();
    expect(payCRow.status).toBe('REFUNDED');

    // Audit trail contains PENDING_PAYMENT -> CONFIRMED -> RESCHEDULED -> CANCELLED_BY_DOCTOR + refund
    const auditRes = await doc1Agent.get(`/api/v1/doctor/appointments/${apptC.apptId}/history`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.refunds).toHaveLength(1);
    expect(auditRes.body.data.refunds[0].status).toBe('PROCESSED');
    expect(auditRes.body.data.history.length).toBeGreaterThanOrEqual(4);

    // Patient received doctor reschedule, doctor cancellation, and refund processed notifications
    const patNotifsRes = await patientAgent.get('/api/v1/notifications');
    expect(patNotifsRes.status).toBe(200);
    const eventTypes = patNotifsRes.body.data.items.map(
      (n: { eventType: string }) => n.eventType,
    );
    expect(eventTypes).toContain('APPOINTMENT_RESCHEDULED');
    expect(eventTypes).toContain('APPOINTMENT_CANCELLED');
    expect(eventTypes).toContain('REFUND_PROCESSED');
  });
});
