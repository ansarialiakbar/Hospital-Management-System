import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicDoctorProfileClient } from '../src/components/doctor/PublicDoctorProfileClient';
import PublicDoctorsDirectoryPage from '../src/app/doctors/page';

const {
  listSpecializationsMock,
  listPublicLocationsMock,
  listPublicDoctorsMock,
  listPublicDoctorSlotsMock,
} = vi.hoisted(() => ({
  listSpecializationsMock: vi.fn(),
  listPublicLocationsMock: vi.fn(),
  listPublicDoctorsMock: vi.fn(),
  listPublicDoctorSlotsMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ session: null, isLoading: false }),
}));

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/services/doctor.service', () => ({
  doctorService: {
    listSpecializations: listSpecializationsMock,
    listPublicLocations: listPublicLocationsMock,
    listPublicDoctors: listPublicDoctorsMock,
    listPublicDoctorSlots: listPublicDoctorSlotsMock,
  },
}));

describe('Doctor Search & Public Profile UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listSpecializationsMock.mockResolvedValue([
      { id: 's1', name: 'Cardiology', slug: 'cardiology', description: null, icon: null },
    ]);
    listPublicLocationsMock.mockResolvedValue([{ city: 'Bengaluru', state: 'Karnataka' }]);
  });

  it('renders search filters and dynamic doctor cards with next available slot badge', async () => {
    listPublicDoctorsMock.mockResolvedValue({
      items: [
        {
          id: 'd1',
          slug: 'dr-rohan-cardio',
          fullName: 'Dr. Rohan Cardio',
          profilePhotoUrl: null,
          primarySpecialization: 'Cardiology',
          specializations: ['Cardiology'],
          experienceYears: 10,
          consultationFeePaise: 50000,
          consultationDurationMins: 20,
          languagesSpoken: ['English', 'Hindi'],
          clinicName: 'Heart Hub',
          city: 'Bengaluru',
          state: 'Karnataka',
          isAcceptingBookings: true,
          nextAvailableSlotUtc: '2026-12-20T04:30:00.000Z',
          availableSlotsNext7Days: 6,
        },
      ],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });

    render(<PublicDoctorsDirectoryPage />);

    expect(await screen.findByText('Dr. Rohan Cardio')).toBeInTheDocument();
    expect(screen.getByText(/6 in 7d/)).toBeInTheDocument();
    expect(screen.getByLabelText('Search by doctor name or treatment')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by specialization')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by location')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by availability')).toBeInTheDocument();
  });

  it('renders dynamic doctor detail with available date pills and slots', async () => {
    listPublicDoctorSlotsMock.mockResolvedValue([
      {
        id: 'slot-1',
        slotDate: '2026-12-20',
        startTimeUtc: '2026-12-20T04:30:00.000Z',
        endTimeUtc: '2026-12-20T04:50:00.000Z',
      },
    ]);

    render(
      <PublicDoctorProfileClient
        slug="dr-rohan-cardio"
        initialDoctor={{
          id: 'd1',
          slug: 'dr-rohan-cardio',
          fullName: 'Dr. Rohan Cardio',
          profilePhotoUrl: null,
          primarySpecialization: 'Cardiology',
          specializations: ['Cardiology'],
          experienceYears: 10,
          consultationFeePaise: 50000,
          consultationDurationMins: 20,
          languagesSpoken: ['English'],
          clinicName: 'Heart Hub',
          clinicAddress: '1 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          timezone: 'Asia/Kolkata',
          isAcceptingBookings: true,
          nextAvailableSlotUtc: '2026-12-20T04:30:00.000Z',
          availableSlotsNext7Days: 2,
          bio: 'Cardiology specialist',
          expertise: ['ECG'],
          qualifications: [
            {
              id: 'q1',
              doctorId: 'd1',
              degree: 'DM Cardiology',
              institution: 'AIIMS',
              yearCompleted: 2016,
            },
          ],
          services: [],
          availableDates: [{ date: '2026-12-20', availableCount: 2 }],
        }}
      />,
    );

    expect(screen.getByText('Dr. Rohan Cardio')).toBeInTheDocument();
    expect(screen.getByText('DM Cardiology')).toBeInTheDocument();
    expect(screen.getByText('2 slots')).toBeInTheDocument();
    expect(await screen.findByText(/10:00 am/i)).toBeInTheDocument();
  });
});
