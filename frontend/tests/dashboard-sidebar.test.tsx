import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthMeResponse, DoctorProfile, PatientProfile, UserRole } from '@hms/shared';
import { DashboardLayout } from '@/components/layout/DashboardLayout';

function makeAuthUser(id: string, email: string, role: UserRole): AuthMeResponse['user'] {
  return {
    id,
    email,
    phone: null,
    role,
    isActive: true,
    emailVerifiedAt: null,
    lastLoginAt: null,
  };
}

function makeDoctorProfile(fullName: string): DoctorProfile {
  return {
    id: 'doc-1',
    userId: 'd1',
    slug: 'dr-saleem',
    fullName,
    profilePhotoUrl: null,
    registrationNumber: 'KMC-1001',
    bio: null,
    expertise: [],
    experienceYears: 5,
    consultationFeePaise: 50000,
    consultationDurationMins: 15,
    languagesSpoken: ['English'],
    clinicName: 'City Heart',
    clinicAddress: '12 Main Rd',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: null,
    timezone: 'Asia/Kolkata',
    approvalStatus: 'APPROVED',
    approvedAt: null,
    rejectionReason: null,
    isAcceptingBookings: true,
  };
}

function makePatientProfile(fullName: string): PatientProfile {
  return {
    id: 'pat-1',
    userId: 'p1',
    fullName,
    dateOfBirth: null,
    gender: null,
    bloodGroup: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    addressLine: null,
    city: 'Bengaluru',
    state: null,
    postalCode: null,
    preferredLanguage: 'en',
  };
}

const { pushMock, logoutMock, mockState } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  logoutMock: vi.fn(),
  mockState: {
    pathname: '/patient',
    session: null as AuthMeResponse | null,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => mockState.pathname,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
      {...props}
    >
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: mockState.session,
    isLoading: false,
    logout: logoutMock,
  }),
}));

describe('Role-Based Dashboard Sidebar Architecture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    logoutMock.mockResolvedValue(undefined);
  });

  it('renders Admin sidebar strictly with admin links and highlights active route', () => {
    mockState.pathname = '/admin';
    mockState.session = {
      user: makeAuthUser('a1', 'admin@hms.local', 'ADMIN'),
      patientProfile: null,
      doctorProfile: null,
    };

    render(
      <DashboardLayout title="Admin Governance Console" subtitle="Manage platform">
        <div>Admin Workspace</div>
      </DashboardLayout>,
    );

    const sidebarNav = screen.getByRole('navigation', { name: 'Sidebar navigation' });
    expect(sidebarNav).toBeInTheDocument();

    const adminLink = screen.getByRole('link', { name: 'Admin Console' });
    expect(adminLink).toHaveAttribute('href', '/admin');
    expect(adminLink).toHaveAttribute('aria-current', 'page');

    expect(screen.getByRole('link', { name: 'Testimonials' })).toHaveAttribute(
      'href',
      '/admin/testimonials',
    );
    expect(screen.getByRole('link', { name: 'Find Doctors' })).toHaveAttribute('href', '/doctors');
    expect(screen.queryByRole('link', { name: 'Availability' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Payments & Receipts' })).not.toBeInTheDocument();
    expect(screen.getAllByText('ADMIN').length).toBeGreaterThanOrEqual(1);
  });

  it('renders Doctor sidebar with all 7 practice links plus Find Doctors and hides Admin/Patient links', () => {
    mockState.pathname = '/doctor/availability';
    mockState.session = {
      user: makeAuthUser('d1', 'saleem@hms.local', 'DOCTOR'),
      patientProfile: null,
      doctorProfile: makeDoctorProfile('Dr. Saleem Khan'),
    };

    render(
      <DashboardLayout title="Availability" subtitle="Manage weekly schedule">
        <div>Doctor Schedule</div>
      </DashboardLayout>,
    );

    const expectedDoctorLinks = [
      ['Overview', '/doctor'],
      ['Live Queue', '/doctor/queue'],
      ['Edit Profile', '/doctor/profile'],
      ['Availability', '/doctor/availability'],
      ['Appointments', '/doctor/appointments'],
      ['Notifications', '/doctor/notifications'],
      ['Profile Preview', '/doctor/preview'],
      ['Find Doctors', '/doctors'],
    ] as const;

    for (const [label, href] of expectedDoctorLinks) {
      expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
    }

    expect(screen.getByRole('link', { name: 'Availability' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Admin Console' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Payments & Receipts' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Dr. Saleem Khan').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('DOCTOR').length).toBeGreaterThanOrEqual(1);
  });

  it('renders Patient sidebar and keeps Appointments active on nested booking review routes', () => {
    mockState.pathname = '/patient/bookings/appt-123';
    mockState.session = {
      user: makeAuthUser('p1', 'rahul@hms.local', 'PATIENT'),
      patientProfile: makePatientProfile('Rahul Kumar'),
      doctorProfile: null,
    };

    render(
      <DashboardLayout title="Review Booking" subtitle="Confirm payment">
        <div>Booking Review</div>
      </DashboardLayout>,
    );

    const expectedPatientLinks = [
      ['Overview', '/patient'],
      ['Find Doctors', '/doctors'],
      ['Appointments', '/patient/appointments'],
      ['Live Queue', '/patient/queue'],
      ['Payments & Receipts', '/patient/payments'],
      ['Notifications', '/patient/notifications'],
      ['Profile', '/patient/profile'],
    ] as const;

    for (const [label, href] of expectedPatientLinks) {
      expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
    }

    expect(screen.getByRole('link', { name: 'Appointments' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Admin Console' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit Profile' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Rahul Kumar').length).toBeGreaterThanOrEqual(1);
  });

  it('toggles desktop sidebar collapsed state, handles mobile drawer close, and triggers sign out', async () => {
    mockState.pathname = '/patient';
    mockState.session = {
      user: makeAuthUser('p1', 'rahul@hms.local', 'PATIENT'),
      patientProfile: makePatientProfile('Rahul Kumar'),
      doctorProfile: null,
    };

    render(
      <DashboardLayout title="Overview" subtitle="Summary">
        <div>Main Content</div>
      </DashboardLayout>,
    );

    const aside = screen.getByLabelText('Dashboard sidebar');
    expect(aside.className).toContain('w-64');

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    fireEvent.click(collapseBtn);

    expect(aside.className).toContain('w-[72px]');
    expect(window.localStorage.getItem('hms.sidebar.collapsed')).toBe('true');

    const expandBtn = screen.getByRole('button', { name: 'Expand sidebar' });
    fireEvent.click(expandBtn);
    expect(aside.className).toContain('w-64');

    // Open mobile drawer and close when selecting a navigation link
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(mobileNav).toBeInTheDocument();

    const mobileAppointmentsLink = mobileNav.querySelector('a[href="/patient/appointments"]');
    expect(mobileAppointmentsLink).not.toBeNull();
    fireEvent.click(mobileAppointmentsLink!);

    await waitFor(() => {
      expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();
    });

    // Sign out from sidebar footer redirects to /login
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
      expect(pushMock).toHaveBeenCalledWith('/login');
    });
  });
});
