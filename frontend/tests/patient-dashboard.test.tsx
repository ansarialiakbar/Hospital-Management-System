import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PatientOverviewPage from '../src/app/patient/page';
import PatientAppointmentsPage from '../src/app/patient/appointments/page';

const { getDashboardMock, listAppointmentsMock } = vi.hoisted(() => ({
  getDashboardMock: vi.fn(),
  listAppointmentsMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/patient',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: { id: 'u1', email: 'patient@hms.local', role: 'PATIENT', isActive: true },
      patientProfile: null,
      doctorProfile: null,
    },
    isLoading: false,
    logout: vi.fn(),
  }),
  getDashboardPathForRole: () => '/patient',
}));

vi.mock('@/services/patient.service', () => ({
  patientService: {
    getDashboard: getDashboardMock,
    listAppointments: listAppointmentsMock,
  },
}));

describe('Patient Dashboard UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders clear empty state when patient has no upcoming appointments', async () => {
    getDashboardMock.mockResolvedValue({
      patientName: 'Rahul Verma',
      stats: {
        upcomingAppointments: 0,
        completedAppointments: 0,
        cancelledAppointments: 0,
        unreadNotifications: 0,
        totalPaidPaise: 0,
      },
      nextAppointment: null,
      recentNotifications: [],
    });

    render(<PatientOverviewPage />);

    expect(await screen.findByText('Welcome back, Rahul Verma')).toBeInTheDocument();
    expect(screen.getByText('No upcoming appointments')).toBeInTheDocument();
    expect(screen.getByText('Browse Doctors')).toBeInTheDocument();
  });

  it('displays next upcoming appointment doctor, specialization, clinic, and status', async () => {
    getDashboardMock.mockResolvedValue({
      patientName: 'Rahul Verma',
      stats: {
        upcomingAppointments: 1,
        completedAppointments: 2,
        cancelledAppointments: 0,
        unreadNotifications: 1,
        totalPaidPaise: 150000,
      },
      nextAppointment: {
        id: 'appt-1',
        bookingReference: 'HMS-2026-001',
        appointmentDate: '2026-12-20',
        scheduledStartUtc: '2026-12-20T05:00:00.000Z',
        scheduledEndUtc: '2026-12-20T05:15:00.000Z',
        status: 'CONFIRMED',
        queueNumber: 4,
        estimatedDurationMins: 15,
        consultationFeePaise: 50000,
        reasonForVisit: 'Checkup',
        cancellationReason: null,
        cancelledAt: null,
        doctor: {
          id: 'doc-1',
          slug: 'dr-ananya-sharma',
          fullName: 'Dr. Ananya Sharma',
          specialization: 'Cardiology',
          clinicName: 'City Heart Clinic',
          clinicAddress: '12 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          timezone: 'Asia/Kolkata',
        },
        payment: {
          id: 'pay-1',
          status: 'CAPTURED',
          amountPaise: 50000,
          currency: 'INR',
          receiptNumber: 'RCP-001',
        },
      },
      recentNotifications: [],
    });

    render(<PatientOverviewPage />);

    expect(await screen.findByText('Dr. Ananya Sharma')).toBeInTheDocument();
    expect(screen.getByText('Cardiology')).toBeInTheDocument();
    expect(screen.getByText('City Heart Clinic, Bengaluru')).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('HMS-2026-001')).toBeInTheDocument();
  });

  it('switches appointment tabs and opens cancellation modal', async () => {
    listAppointmentsMock.mockResolvedValue({
      items: [
        {
          id: 'appt-2',
          bookingReference: 'HMS-2026-002',
          appointmentDate: '2028-01-15',
          scheduledStartUtc: '2028-01-15T05:00:00.000Z',
          scheduledEndUtc: '2028-01-15T05:15:00.000Z',
          status: 'CONFIRMED',
          queueNumber: null,
          estimatedDurationMins: 15,
          consultationFeePaise: 60000,
          reasonForVisit: null,
          cancellationReason: null,
          cancelledAt: null,
          doctor: {
            id: 'doc-1',
            slug: 'dr-ananya-sharma',
            fullName: 'Dr. Ananya Sharma',
            specialization: 'Cardiology',
            clinicName: 'City Heart Clinic',
            clinicAddress: '12 MG Road',
            city: 'Bengaluru',
            state: 'Karnataka',
            timezone: 'Asia/Kolkata',
          },
          payment: null,
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    render(<PatientAppointmentsPage />);

    expect(await screen.findByText('HMS-2026-002')).toBeInTheDocument();
    const cancelBtn = await screen.findByText('Cancel Appointment');
    fireEvent.click(cancelBtn);
    expect(screen.getByText('Confirm Cancellation')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Keep Appointment'));
    fireEvent.click(screen.getByText('Previous'));
    await waitFor(() => {
      expect(listAppointmentsMock).toHaveBeenCalledWith({ scope: 'past', page: 1, limit: 10 });
    });

    // Previous tab defaults to structured Appointment History Table view and allows toggling Cards/Table
    expect(screen.getByRole('table')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cards/i }));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Table/i }));
    expect(screen.getByRole('table')).toBeInTheDocument();

    // Mobile drawer menu opens PortalShell Sheet navigation
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeInTheDocument();
  });
});
