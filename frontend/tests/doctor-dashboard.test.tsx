import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DoctorDashboardPage from '../src/app/doctor/page';
import DoctorProfilePreviewPage from '../src/app/doctor/preview/page';

const { getDashboardMock, getMyProfileMock } = vi.hoisted(() => ({
  getDashboardMock: vi.fn(),
  getMyProfileMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/doctor',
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
      user: { id: 'u2', email: 'doctor@hms.local', role: 'DOCTOR', isActive: true },
      patientProfile: null,
      doctorProfile: null,
    },
    isLoading: false,
    logout: vi.fn(),
  }),
  getDashboardPathForRole: () => '/doctor',
}));

vi.mock('@/services/doctor.service', () => ({
  doctorService: {
    getDashboard: getDashboardMock,
    getMyProfile: getMyProfileMock,
  },
}));

describe('Doctor Dashboard & Preview UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders PENDING approval status and empty schedule states on Doctor Dashboard', async () => {
    getDashboardMock.mockResolvedValue({
      doctor: {
        id: 'doc-1',
        userId: 'u2',
        slug: 'dr-meera-iyer',
        fullName: 'Dr. Meera Iyer',
        profilePhotoUrl: null,
        registrationNumber: 'KMC-1002',
        bio: null,
        expertise: [],
        experienceYears: 5,
        consultationFeePaise: 70000,
        consultationDurationMins: 15,
        languagesSpoken: ['English'],
        clinicName: 'Lotus Clinic',
        clinicAddress: '12 Church St',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: null,
        timezone: 'Asia/Kolkata',
        approvalStatus: 'PENDING',
        approvedAt: null,
        rejectionReason: null,
        isAcceptingBookings: true,
        qualifications: [],
        specializations: [],
        services: [],
      },
      stats: {
        todayAppointments: 0,
        upcomingAppointments: 0,
        completedAppointments: 0,
        totalEarnedPaise: 0,
      },
      todaySchedule: [],
      upcomingAppointments: [],
    });

    render(<DoctorDashboardPage />);

    expect(await screen.findByText('Welcome, Dr. Meera Iyer')).toBeInTheDocument();
    expect(screen.getByText('Profile Approval Status: PENDING')).toBeInTheDocument();
    expect(screen.getByText('No appointments scheduled for today')).toBeInTheDocument();
    expect(screen.getByText('No upcoming appointments')).toBeInTheDocument();
  });

  it('renders Doctor Profile Preview dynamically from full profile data', async () => {
    getMyProfileMock.mockResolvedValue({
      id: 'doc-1',
      userId: 'u2',
      slug: 'dr-meera-iyer',
      fullName: 'Dr. Meera Iyer',
      profilePhotoUrl: null,
      registrationNumber: 'KMC-1002',
      bio: 'Experienced cardiologist.',
      expertise: ['ECG Evaluation', 'Hypertension'],
      experienceYears: 12,
      consultationFeePaise: 90000,
      consultationDurationMins: 20,
      languagesSpoken: ['English', 'Tamil'],
      clinicName: 'Lotus Heart Center',
      clinicAddress: '22 Church St',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      timezone: 'Asia/Kolkata',
      approvalStatus: 'APPROVED',
      approvedAt: '2026-12-15T10:00:00.000Z',
      rejectionReason: null,
      isAcceptingBookings: true,
      qualifications: [
        { id: 'q1', doctorId: 'doc-1', degree: 'DM Cardiology', institution: 'CMC Vellore', yearCompleted: 2016 },
      ],
      specializations: [
        { specializationId: 's1', name: 'Cardiology', slug: 'cardiology', isPrimary: true },
      ],
      services: [
        {
          id: 'svc1',
          doctorId: 'doc-1',
          catalogServiceId: null,
          name: '2D Echo Screening',
          description: 'Cardiac ultrasound',
          durationMins: 30,
          feePaise: 150000,
          isActive: true,
        },
      ],
    });

    render(<DoctorProfilePreviewPage />);

    expect(await screen.findByText('Dr. Meera Iyer')).toBeInTheDocument();
    expect(screen.getByText('Cardiology')).toBeInTheDocument();
    expect(screen.getByText('DM Cardiology')).toBeInTheDocument();
    expect(screen.getByText('ECG Evaluation')).toBeInTheDocument();
    expect(screen.getByText('2D Echo Screening')).toBeInTheDocument();
    expect(screen.getByText('Lotus Heart Center')).toBeInTheDocument();
  });
});
