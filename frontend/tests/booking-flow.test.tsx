import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingDetailResponse, PublicDoctorDetail } from '@hms/shared';
import { PatientBookingReviewClient } from '../src/components/booking/PatientBookingReviewClient';
import { PublicDoctorProfileClient } from '../src/components/doctor/PublicDoctorProfileClient';

const {
  pushMock,
  useAuthMock,
  toastSuccessMock,
  toastErrorMock,
  toastInfoMock,
  listPublicDoctorSlotsMock,
  reserveBookingMock,
  getBookingDetailMock,
  releaseBookingMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  useAuthMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
  toastInfoMock: vi.fn(),
  listPublicDoctorSlotsMock: vi.fn(),
  reserveBookingMock: vi.fn(),
  getBookingDetailMock: vi.fn(),
  releaseBookingMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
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
  useAuth: () => useAuthMock(),
}));

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({
    success: toastSuccessMock,
    error: toastErrorMock,
    info: toastInfoMock,
  }),
}));

vi.mock('@/services/doctor.service', () => ({
  doctorService: {
    listPublicDoctorSlots: listPublicDoctorSlotsMock,
  },
}));

vi.mock('@/services/booking.service', () => ({
  bookingService: {
    reserve: reserveBookingMock,
    getDetail: getBookingDetailMock,
    release: releaseBookingMock,
  },
}));

const sampleDoctor: PublicDoctorDetail = {
  id: 'doc-1',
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
      doctorId: 'doc-1',
      degree: 'DM Cardiology',
      institution: 'AIIMS',
      yearCompleted: 2016,
    },
  ],
  services: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      doctorId: 'doc-1',
      catalogServiceId: null,
      name: 'ECG Consultation',
      description: 'ECG evaluation',
      durationMins: 30,
      feePaise: 75000,
      isActive: true,
    },
  ],
  availableDates: [{ date: '2026-12-20', availableCount: 1 }],
};

describe('Appointment Booking Flow UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listPublicDoctorSlotsMock.mockResolvedValue([
      {
        id: '22222222-2222-4222-8222-222222222222',
        slotDate: '2026-12-20',
        startTimeUtc: '2026-12-20T04:30:00.000Z',
        endTimeUtc: '2026-12-20T04:50:00.000Z',
      },
    ]);
  });

  it('prompts unauthenticated visitors to sign in with next return URL when reserving a slot', async () => {
    useAuthMock.mockReturnValue({ session: null, isLoading: false });

    render(<PublicDoctorProfileClient slug="dr-rohan-cardio" initialDoctor={sampleDoctor} />);

    const slotBtn = await screen.findByRole('button', { name: /10:00 am/i });
    fireEvent.click(slotBtn);

    const actionBtn = screen.getByRole('button', { name: /Sign in to Reserve Slot/i });
    fireEvent.click(actionBtn);

    expect(pushMock).toHaveBeenCalledWith('/login?next=%2Fdoctors%2Fdr-rohan-cardio');
    expect(reserveBookingMock).not.toHaveBeenCalled();
  });

  it('reserves selected slot with optional service and reason and navigates to booking review', async () => {
    useAuthMock.mockReturnValue({
      session: { user: { id: 'u1', role: 'PATIENT', email: 'pat@hms.test', fullName: 'Patient' } },
      isLoading: false,
    });
    reserveBookingMock.mockResolvedValue({
      id: 'appt-99',
      bookingReference: 'HMS-20261220-ABC123',
      status: 'PENDING_PAYMENT',
    });

    render(<PublicDoctorProfileClient slug="dr-rohan-cardio" initialDoctor={sampleDoctor} />);

    const slotBtn = await screen.findByRole('button', { name: /10:00 am/i });
    fireEvent.click(slotBtn);

    fireEvent.change(screen.getByLabelText(/Consultation Service/i), {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });
    fireEvent.change(screen.getByLabelText(/Reason for Visit/i), {
      target: { value: 'Annual checkup' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Review & Reserve Slot/i }));

    await waitFor(() => {
      expect(reserveBookingMock).toHaveBeenCalledWith({
        slotId: '22222222-2222-4222-8222-222222222222',
        serviceId: '11111111-1111-4111-8111-111111111111',
        reasonForVisit: 'Annual checkup',
      });
    });

    expect(pushMock).toHaveBeenCalledWith('/patient/bookings/appt-99');
  });

  it('renders booking review details, countdown, Phase 8 payment notice, and releases hold cleanly', async () => {
    const detail: BookingDetailResponse = {
      id: 'appt-99',
      bookingReference: 'HMS-20261220-ABC123',
      status: 'PENDING_PAYMENT',
      appointmentDate: '2026-12-20',
      scheduledStartUtc: '2026-12-20T04:30:00.000Z',
      scheduledEndUtc: '2026-12-20T04:50:00.000Z',
      estimatedDurationMins: 30,
      consultationFeePaise: 75000,
      reasonForVisit: 'Annual checkup',
      reservationExpiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
      queueNumber: null,
      doctor: {
        id: 'doc-1',
        slug: 'dr-rohan-cardio',
        fullName: 'Dr. Rohan Cardio',
        primarySpecialization: 'Cardiology',
        clinicName: 'Heart Hub',
        clinicAddress: '1 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        timezone: 'Asia/Kolkata',
      },
      service: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'ECG Consultation',
        durationMins: 30,
        feePaise: 75000,
      },
      history: [
        {
          id: 'h1',
          fromStatus: null,
          toStatus: 'PENDING_PAYMENT',
          reason: 'Temporary slot reservation created pending payment',
          createdAt: new Date().toISOString(),
        },
      ],
      payment: null,
    };

    getBookingDetailMock.mockResolvedValue(detail);
    releaseBookingMock.mockResolvedValue({ released: true });

    render(<PatientBookingReviewClient appointmentId="appt-99" />);

    expect(await screen.findByText('HMS-20261220-ABC123')).toBeInTheDocument();
    expect(screen.getByText('Dr. Rohan Cardio')).toBeInTheDocument();
    expect(screen.getByText('ECG Consultation')).toBeInTheDocument();
    expect(await screen.findByTestId('reservation-countdown')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Proceed to Payment/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Cancel Hold & Change Slot/i }));

    await waitFor(() => {
      expect(releaseBookingMock).toHaveBeenCalledWith('appt-99');
    });
    expect(pushMock).toHaveBeenCalledWith('/doctors/dr-rohan-cardio');
  });
});
