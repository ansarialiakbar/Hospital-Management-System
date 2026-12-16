import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findContextMock,
  enqueueMultiChannelMock,
  dispatchNotificationJobMock,
} = vi.hoisted(() => ({
  findContextMock: vi.fn(),
  enqueueMultiChannelMock: vi.fn(),
  dispatchNotificationJobMock: vi.fn(),
}));

vi.mock('../../src/modules/notifications/notifications.repository', () => ({
  notificationsRepository: {
    findAppointmentNotificationContext: findContextMock,
    enqueueMultiChannelNotifications: enqueueMultiChannelMock,
  },
}));

vi.mock('../../src/modules/notifications/notifications.queue', () => ({
  dispatchNotificationJob: dispatchNotificationJobMock,
  closeNotificationQueue: vi.fn(),
}));

import { notificationsService } from '../../src/modules/notifications/notifications.service';

const baseContext = {
  appointmentId: 'appt-1',
  bookingReference: 'HMS-20261220-ABC123',
  status: 'CONFIRMED',
  appointmentDate: '2026-12-20',
  scheduledStartUtc: new Date('2026-12-20T04:30:00.000Z'),
  scheduledEndUtc: new Date('2026-12-20T05:00:00.000Z'),
  consultationFeePaise: 50000,
  cancellationReason: null,
  patientUserId: 'user-pat-1',
  patientEmail: 'patient@hms.test',
  patientPhone: '+919876543210',
  patientName: 'Asha Sharma',
  doctorId: 'doc-1',
  doctorUserId: 'user-doc-1',
  doctorEmail: 'doctor@hms.test',
  doctorPhone: '+919811112222',
  doctorName: 'Dr. Meera Iyer',
  clinicName: 'Arogya Clinic',
  clinicAddress: '14 Indiranagar',
  city: 'Bengaluru',
  state: 'Karnataka',
  timezone: 'Asia/Kolkata',
  serviceName: 'Cardiology Consult',
  receiptNumber: 'RCP-20261220-123456',
  razorpayOrderId: 'order_123',
  razorpayPaymentId: 'pay_123',
  paymentAmountPaise: 50000,
  paymentMethod: 'upi',
};

describe('NotificationsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findContextMock.mockResolvedValue(baseContext);
    enqueueMultiChannelMock.mockResolvedValue(['notif-email-1']);
    dispatchNotificationJobMock.mockResolvedValue(undefined);
  });

  it('enqueues confirmation, receipt, and doctor booking alerts with clinic address and local timezone', async () => {
    await notificationsService.notifyAppointmentConfirmed('appt-1');

    expect(enqueueMultiChannelMock).toHaveBeenCalledTimes(3);

    const patientConfirmCall = enqueueMultiChannelMock.mock.calls[0]?.[0];
    expect(patientConfirmCall.eventType).toBe('APPOINTMENT_CONFIRMED');
    expect(patientConfirmCall.userId).toBe('user-pat-1');
    expect(patientConfirmCall.body).toContain('HMS-20261220-ABC123');
    expect(patientConfirmCall.body).toContain('Arogya Clinic, 14 Indiranagar, Bengaluru, Karnataka');
    expect(patientConfirmCall.body).toContain('RCP-20261220-123456');
    expect(patientConfirmCall.body).toContain('10:00 am');
    expect(patientConfirmCall.dedupeByEventAndAppointment).toBe(true);

    const receiptCall = enqueueMultiChannelMock.mock.calls[1]?.[0];
    expect(receiptCall.eventType).toBe('PAYMENT_RECEIPT');
    expect(receiptCall.body).toContain('pay_123');

    const doctorCall = enqueueMultiChannelMock.mock.calls[2]?.[0];
    expect(doctorCall.eventType).toBe('DOCTOR_NEW_APPOINTMENT');
    expect(doctorCall.userId).toBe('user-doc-1');
    expect(doctorCall.body).toContain('Asha Sharma');

    expect(dispatchNotificationJobMock).toHaveBeenCalledTimes(3);
  });

  it('never throws when repository or queue fails so confirmed bookings remain intact', async () => {
    enqueueMultiChannelMock.mockRejectedValueOnce(new Error('Simulated DB notification error'));
    await expect(notificationsService.notifyAppointmentConfirmed('appt-1')).resolves.toBeUndefined();

    enqueueMultiChannelMock.mockResolvedValue(['notif-email-2']);
    dispatchNotificationJobMock.mockRejectedValueOnce(new Error('Redis down'));
    await expect(notificationsService.notifyAppointmentDelay('appt-1', 20, 'Emergency case')).resolves.toBeUndefined();
  });
});
