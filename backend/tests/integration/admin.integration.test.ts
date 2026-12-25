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

const TEST_KEY_ID = 'rzp_test_admin_key';
const TEST_KEY_SECRET = 'rzp_test_admin_secret';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await db.raw('SELECT 1');
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

describe('Admin Dashboard & RBAC Governance Integration (PostgreSQL)', () => {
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

  it('enforces ADMIN-only RBAC and supports full platform management, catalog CRUD, refunds, issues, and audit logs', async (ctx) => {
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
    vi.spyOn(defaultRazorpayGateway, 'fetchOrderPayments').mockResolvedValue([]);
    vi.spyOn(defaultRazorpayGateway, 'fetchPaymentRefunds').mockResolvedValue([]);

    let orderSeq = 0;
    const orderAmounts = new Map<string, number>();
    const paymentOrderMap = new Map<string, string>();

    vi.spyOn(defaultRazorpayGateway, 'createOrder').mockImplementation(async (input) => {
      orderSeq += 1;
      const id = `order_adm_${Date.now()}_${orderSeq}`;
      orderAmounts.set(id, input.amountPaise);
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

    vi.spyOn(defaultRazorpayGateway, 'fetchPayment').mockImplementation(async (paymentId) => {
      const orderId = paymentOrderMap.get(paymentId) ?? null;
      return {
        id: paymentId,
        entity: 'payment',
        amount: orderId ? (orderAmounts.get(orderId) ?? 50000) : 50000,
        currency: 'INR',
        status: 'captured',
        order_id: orderId,
        method: 'upi',
        captured: true,
        error_code: null,
        error_description: null,
      };
    });

    vi.spyOn(defaultRazorpayGateway, 'initiateRefund').mockImplementation(async (input) => ({
      id: `rfnd_adm_${Date.now()}`,
      entity: 'refund',
      amount: input.amountPaise,
      currency: 'INR',
      payment_id: input.paymentId,
      status: 'processed',
      notes: input.notes,
    }));

    const app = createApp();
    const suffix = Date.now();
    const adminEmail = `adm12-${suffix}@hms.test`;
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
      fullName: `Dr. Vikram Seth ${suffix}`,
      email: `doc12-${suffix}@hms.test`,
      phone: `+9194${String(suffix).slice(-8)}`,
      password: 'DoctorPass@123',
      registrationNumber: `KMC12-${suffix}`,
      clinicName: 'Metro Heart Institute',
      clinicAddress: '10 Residency Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      consultationFeePaise: 50000,
    });
    expect(regDoc.status).toBe(201);
    const doctorId = regDoc.body.data.doctorProfile.id as string;

    const patientAgent = request.agent(app);
    const regPat = await patientAgent.post('/api/v1/auth/register/patient').send({
      fullName: `Admin Test Patient ${suffix}`,
      email: `pat12-${suffix}@hms.test`,
      phone: `+9195${String(suffix).slice(-8)}`,
      password: 'PatientPass@123',
    });
    expect(regPat.status).toBe(201);
    const patientId = regPat.body.data.patientProfile.id as string;

    // 1. RBAC checks: patients & doctors MUST receive 403 across all admin endpoints
    for (const agent of [patientAgent, doctorAgent]) {
      expect((await agent.get('/api/v1/admin/dashboard')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/patients')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/appointments')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/payments')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/refunds')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/issues')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/audit-logs')).status).toBe(403);
      expect(
        (
          await agent.post('/api/v1/admin/clinics').send({
            name: 'Forbidden Clinic',
            address: '123 Fake St',
            city: 'Delhi',
            state: 'Delhi',
          })
        ).status,
      ).toBe(403);
    }

    // 2. Approve doctor & manage catalog (specializations, services, clinics)
    const approveRes = await adminAgent
      .patch(`/api/v1/admin/doctors/${doctorId}/approval`)
      .send({ status: 'APPROVED' });
    expect(approveRes.status).toBe(200);

    const specCreate = await adminAgent.post('/api/v1/admin/specializations').send({
      name: `Immunology ${suffix}`,
      description: 'Clinical immunology',
    });
    expect(specCreate.status).toBe(201);
    const specId = specCreate.body.data.id as string;

    const svcCreate = await adminAgent.post('/api/v1/admin/services').send({
      name: `Allergy Panel ${suffix}`,
      description: 'Comprehensive panel',
    });
    expect(svcCreate.status).toBe(201);

    const clinicCreate = await adminAgent.post('/api/v1/admin/clinics').send({
      name: `Apollo Central ${suffix}`,
      address: '50 Brigade Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      phone: '+918040001234',
    });
    expect(clinicCreate.status).toBe(201);
    const clinicId = clinicCreate.body.data.id as string;

    const clinicUpdate = await adminAgent
      .patch(`/api/v1/admin/clinics/${clinicId}`)
      .send({ isActive: false });
    expect(clinicUpdate.status).toBe(200);
    expect(clinicUpdate.body.data.isActive).toBe(false);

    // Assign specialization to doctor and verify deletion returns 409 guard
    await db('doctor_specializations').insert({
      doctor_id: doctorId,
      specialization_id: specId,
      is_primary: true,
    });
    const specDeleteConflict = await adminAgent.delete(`/api/v1/admin/specializations/${specId}`);
    expect(specDeleteConflict.status).toBe(409);

    // 3. Book + Pay appointment, submit Reported Issue, Admin cancel & refund, resolve Issue
    const futureDate = addDaysToDateString(new Date().toISOString().slice(0, 10), 5);
    const ruleRes = await doctorAgent.post('/api/v1/availability').send({
      scheduleType: 'EXTRA_HOURS',
      specificDate: futureDate,
      startTime: '10:00',
      endTime: '13:00',
    });
    expect(ruleRes.status).toBe(201);

    const reserveRes = await patientAgent.post('/api/v1/appointments/reserve').send({
      doctorId,
      availabilityId: ruleRes.body.data.rule.id,
      appointmentDate: futureDate,
      reasonForVisit: 'Admin lifecycle test',
    });
    expect(reserveRes.status).toBe(201);
    const apptId = reserveRes.body.data.id as string;

    const orderRes = await patientAgent.post('/api/v1/payments/create-order').send({
      appointmentId: apptId,
    });
    expect(orderRes.status).toBe(201);
    const rzpOrderId = orderRes.body.data.razorpayOrderId as string;
    const rzpPaymentId = `pay_adm12_${suffix}`;
    paymentOrderMap.set(rzpPaymentId, rzpOrderId);
    const sig = crypto
      .createHmac('sha256', TEST_KEY_SECRET)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex');
    const verifyRes = await patientAgent.post('/api/v1/payments/verify').send({
      appointmentId: apptId,
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: rzpPaymentId,
      razorpaySignature: sig,
    });
    expect(verifyRes.status).toBe(200);

    // Patient submits an issue
    const issueRes = await patientAgent.post('/api/v1/issues').send({
      appointmentId: apptId,
      category: 'BILLING',
      subject: `Need receipt assistance ${suffix}`,
      description: 'Testing issue creation from patient portal for admin triage.',
    });
    expect(issueRes.status).toBe(201);
    const issueId = issueRes.body.data.id as string;

    // Admin resolves issue
    const issueUpdateRes = await adminAgent.patch(`/api/v1/admin/issues/${issueId}`).send({
      status: 'RESOLVED',
      resolutionNotes: 'Verified receipt and closed ticket.',
    });
    expect(issueUpdateRes.status).toBe(200);
    expect(issueUpdateRes.body.data.status).toBe('RESOLVED');

    // Admin cancels appointment with full refund
    const adminCancelRes = await adminAgent
      .post(`/api/v1/admin/appointments/${apptId}/cancel`)
      .send({
        reason: 'Doctor OPD rescheduled by hospital operations',
        initiateRefund: true,
      });
    expect(adminCancelRes.status).toBe(200);
    expect(adminCancelRes.body.data.status).toBe('CANCELLED_BY_DOCTOR');
    expect(adminCancelRes.body.data.refundAmountPaise).toBe(50000);
    expect(adminCancelRes.body.data.refundStatus).toBe('PROCESSED');

    // Admin patient deactivate & reactivate
    const deactivatePat = await adminAgent
      .patch(`/api/v1/admin/patients/${patientId}/status`)
      .send({ isActive: false, reason: 'Verification hold' });
    expect(deactivatePat.status).toBe(200);
    expect(deactivatePat.body.data.isActive).toBe(false);

    // Admin dashboard, appointments, payments, refunds, and audit logs reflect real DB state
    const [dashRes, patListRes, apptListRes, payListRes, refundListRes, auditRes] =
      await Promise.all([
        adminAgent.get('/api/v1/admin/dashboard'),
        adminAgent.get(`/api/v1/admin/patients?q=${encodeURIComponent(`Admin Test Patient ${suffix}`)}`),
        adminAgent.get('/api/v1/admin/appointments?status=CANCELLED_BY_DOCTOR'),
        adminAgent.get('/api/v1/admin/payments?status=REFUNDED'),
        adminAgent.get('/api/v1/admin/refunds?status=PROCESSED'),
        adminAgent.get('/api/v1/admin/audit-logs?limit=25'),
      ]);

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.stats.totalDoctors).toBeGreaterThanOrEqual(1);
    expect(patListRes.body.data.items).toHaveLength(1);
    expect(apptListRes.body.data.items.some((a: { id: string }) => a.id === apptId)).toBe(true);
    expect(payListRes.body.data.items.some((p: { appointmentId: string }) => p.appointmentId === apptId)).toBe(true);
    expect(refundListRes.body.data.items.some((r: { appointmentId: string }) => r.appointmentId === apptId)).toBe(true);

    const actions = auditRes.body.data.map((l: { action: string }) => l.action);
    expect(actions).toContain('DOCTOR_APPROVAL_APPROVED');
    expect(actions).toContain('CLINIC_CREATED');
    expect(actions).toContain('ISSUE_RESOLVED');
    expect(actions).toContain('ADMIN_APPOINTMENT_CANCELLED');
    expect(actions).toContain('PATIENT_DEACTIVATED');

    // Admin updates dynamic public contact settings and verifies public GET endpoint
    const updateContactRes = await adminAgent.put('/api/v1/admin/settings/contact').send({
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 11111',
      email: `support-${suffix}@hms.test`,
      address: '22 Clinic Avenue',
    });
    expect(updateContactRes.status).toBe(200);

    const publicContactRes = await request(app).get('/api/v1/public/contact');
    expect(publicContactRes.status).toBe(200);
    expect(publicContactRes.body.data).toEqual({
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 11111',
      email: `support-${suffix}@hms.test`,
      address: '22 Clinic Avenue',
    });
  });
});
