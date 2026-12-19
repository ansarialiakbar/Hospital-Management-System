import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DoctorAppointmentsPage from '../src/app/doctor/appointments/page';

const {
  listAppointmentsMock,
  cancelAppointmentMock,
  getAppointmentHistoryMock,
  getRescheduleSessionsMock,
} = vi.hoisted(() => ({
  listAppointmentsMock: vi.fn(),
  cancelAppointmentMock: vi.fn(),
  getAppointmentHistoryMock: vi.fn(),
  getRescheduleSessionsMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/doctor/appointments',
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: { id: 'doc-user-1', email: 'dr.ali@hms.local', role: 'DOCTOR', isActive: true },
      patientProfile: null,
      doctorProfile: { id: 'doc-1', timezone: 'Asia/Kolkata' },
    },
    isLoading: false,
    logout: vi.fn(),
  }),
  getDashboardPathForRole: () => '/doctor',
}));

vi.mock('@/services/doctor.service', () => ({
  doctorService: {
    listAppointments: listAppointmentsMock,
    cancelAppointment: cancelAppointmentMock,
    getAppointmentHistory: getAppointmentHistoryMock,
    getRescheduleSessions: getRescheduleSessionsMock,
  },
}));

describe('Doctor Appointment Cancellation, Reschedule & History UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('cancels a patient appointment with 100% refund and opens audit history modal', async () => {
    const futureStart = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 28 * 3600 * 1000).toISOString();

    listAppointmentsMock.mockResolvedValue({
      items: [
        {
          id: 'appt-doc-1',
          bookingReference: 'HMS-20261221-DOC1',
          appointmentDate: '2026-12-21',
          scheduledStartUtc: futureStart,
          scheduledEndUtc: futureEnd,
          status: 'CONFIRMED',
          queueNumber: 1,
          estimatedDurationMins: 15,
          consultationFeePaise: 50000,
          reasonForVisit: 'Checkup',
          cancellationReason: null,
          serviceName: 'Consultation',
          paymentStatus: 'CAPTURED',
          refundStatus: null,
          refundAmountPaise: 0,
          patient: {
            id: 'pat-1',
            fullName: 'Rahul Kumar',
            gender: 'MALE',
            preferredLanguage: 'English',
          },
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    cancelAppointmentMock.mockResolvedValue({
      appointmentId: 'appt-doc-1',
      status: 'CANCELLED_BY_DOCTOR',
      refundTier: 'FULL_REFUND',
      refundAmountPaise: 50000,
      refundId: 'ref-1',
      refundStatus: 'PROCESSED',
      razorpayRefundId: 'rfnd_doc_cancel_1',
    });

    getAppointmentHistoryMock.mockResolvedValue({
      appointmentId: 'appt-doc-1',
      bookingReference: 'HMS-20261221-DOC1',
      status: 'CANCELLED_BY_DOCTOR',
      history: [
        {
          id: 'h1',
          fromStatus: 'CONFIRMED',
          toStatus: 'CANCELLED_BY_DOCTOR',
          reason: 'Emergency surgery called',
          changedByName: 'Dr. Ali Akbar',
          changedByRole: 'DOCTOR',
          metadata: {},
          createdAt: new Date().toISOString(),
        },
      ],
      refunds: [
        {
          id: 'ref-1',
          paymentId: 'pay-1',
          appointmentId: 'appt-doc-1',
          razorpayRefundId: 'rfnd_doc_cancel_1',
          amountPaise: 50000,
          status: 'PROCESSED',
          reason: 'Cancelled by doctor: Emergency surgery called',
          processedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });

    render(<DoctorAppointmentsPage />);

    expect(await screen.findByText('HMS-20261221-DOC1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Cancel Patient Appointment')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Cancellation Reason'), {
      target: { value: 'Emergency surgery called' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Doctor Cancellation' }));

    await waitFor(() => {
      expect(cancelAppointmentMock).toHaveBeenCalledWith('appt-doc-1', {
        reason: 'Emergency surgery called',
      });
    });

    expect(await screen.findByText(/rfnd_doc_cancel_1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(await screen.findByText('Appointment Audit Trail')).toBeInTheDocument();
    expect(await screen.findByText(/CONFIRMED -> CANCELLED_BY_DOCTOR/i)).toBeInTheDocument();
  });
});
