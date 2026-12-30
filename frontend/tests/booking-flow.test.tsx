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
  listPublicDoctorSessionsMock,
  reserveBookingMock,
  getBookingDetailMock,
  releaseBookingMock,
  createOrderMock,
  verifyPaymentMock,
  reportFailureMock,
  reconcilePaymentMock,
  loadRazorpayMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  useAuthMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
  toastInfoMock: vi.fn(),
  listPublicDoctorSessionsMock: vi.fn(),
  reserveBookingMock: vi.fn(),
  getBookingDetailMock: vi.fn(),
  releaseBookingMock: vi.fn(),
  createOrderMock: vi.fn(),
  verifyPaymentMock: vi.fn(),
  reportFailureMock: vi.fn(),
  reconcilePaymentMock: vi.fn(),
  loadRazorpayMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => '/doctors/dr-test',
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
    listPublicDoctorSessions: listPublicDoctorSessionsMock,
  },
}));

vi.mock('@/services/booking.service', () => ({
  bookingService: {
    reserve: reserveBookingMock,
    getDetail: getBookingDetailMock,
    release: releaseBookingMock,
  },
}));

vi.mock('@/services/payment.service', () => ({
  paymentService: {
    createOrder: createOrderMock,
    verifyPayment: verifyPaymentMock,
    reportFailure: reportFailureMock,
    reconcile: reconcilePaymentMock,
  },
}));

vi.mock('@/lib/razorpay', () => ({
  loadRazorpayCheckoutScript: loadRazorpayMock,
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

function makeBookingDetail(overrides?: Partial<BookingDetailResponse>): BookingDetailResponse {
  return {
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
    ...overrides,
  };
}

describe('Appointment Booking & Razorpay Payment Flow UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listPublicDoctorSessionsMock.mockResolvedValue([
      {
        availabilityId: '22222222-2222-4222-8222-222222222222',
        date: '2026-12-20',
        scheduleType: 'WEEKLY_RECURRING',
        startTime: '09:00',
        endTime: '11:00',
        startTimeUtc: '2026-12-20T03:30:00.000Z',
        endTimeUtc: '2026-12-20T05:30:00.000Z',
        label: 'Morning Session',
      },
    ]);
  });

  it('prompts unauthenticated visitors to sign in with next return URL when booking a session', async () => {
    useAuthMock.mockReturnValue({ session: null, isLoading: false });

    render(<PublicDoctorProfileClient slug="dr-rohan-cardio" initialDoctor={sampleDoctor} />);

    expect(await screen.findByText('Morning Session')).toBeInTheDocument();

    const actionBtn = screen.getByRole('button', { name: /Sign in to Book & Get Token/i });
    fireEvent.click(actionBtn);

    expect(pushMock).toHaveBeenCalledWith('/login?next=%2Fdoctors%2Fdr-rohan-cardio');
    expect(reserveBookingMock).not.toHaveBeenCalled();
  });

  it('books selected clinic session with optional service and reason and navigates to booking review', async () => {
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

    expect(await screen.findByText('Morning Session')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Consultation Service/i), {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });
    fireEvent.change(screen.getByLabelText(/Reason for Visit/i), {
      target: { value: 'Annual checkup' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Review & Get Token/i }));

    await waitFor(() => {
      expect(reserveBookingMock).toHaveBeenCalledWith({
        doctorId: 'doc-1',
        availabilityId: '22222222-2222-4222-8222-222222222222',
        appointmentDate: '2026-12-20',
        serviceId: '11111111-1111-4111-8111-111111111111',
        reasonForVisit: 'Annual checkup',
      });
    });

    expect(pushMock).toHaveBeenCalledWith('/patient/bookings/appt-99');
  });

  it('opens Razorpay Checkout, verifies signature on backend, and displays confirmed appointment state', async () => {
    getBookingDetailMock
      .mockResolvedValueOnce(makeBookingDetail())
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: 'CONFIRMED',
          reservationExpiresAt: null,
          payment: {
            id: 'pay-1',
            status: 'CAPTURED',
            amountPaise: 75000,
            currency: 'INR',
            razorpayOrderId: 'order_test_99',
          },
        }),
      );

    createOrderMock.mockResolvedValue({
      paymentId: 'pay-1',
      appointmentId: 'appt-99',
      bookingReference: 'HMS-20261220-ABC123',
      razorpayOrderId: 'order_test_99',
      razorpayKeyId: 'rzp_test_key',
      amountPaise: 75000,
      currency: 'INR',
      mode: 'test',
      status: 'CREATED',
      alreadyCaptured: false,
      prefill: { name: 'Patient', email: 'pat@hms.test', contact: null },
    });
    loadRazorpayMock.mockResolvedValue(true);
    verifyPaymentMock.mockResolvedValue({
      paymentId: 'pay-1',
      appointmentId: 'appt-99',
      appointmentStatus: 'CONFIRMED',
      paymentStatus: 'CAPTURED',
      receiptNumber: 'RCP-20261220-XYZ999',
      verified: true,
    });

    class MockRazorpay {
      private opts: { handler: (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void };
      constructor(opts: { handler: (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void }) {
        this.opts = opts;
      }
      on() {}
      open() {
        this.opts.handler({
          razorpay_order_id: 'order_test_99',
          razorpay_payment_id: 'pay_rzp_99',
          razorpay_signature: 'sig_99',
        });
      }
    }
    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;

    render(<PatientBookingReviewClient appointmentId="appt-99" />);

    expect(await screen.findByText('HMS-20261220-ABC123')).toBeInTheDocument();
    expect(await screen.findByTestId('reservation-countdown')).toBeInTheDocument();

    const payButton = screen.getByRole('button', { name: /Proceed to Payment/i });
    expect(payButton).toBeEnabled();
    fireEvent.click(payButton);

    await waitFor(() => {
      expect(createOrderMock).toHaveBeenCalledWith('appt-99');
      expect(verifyPaymentMock).toHaveBeenCalledWith({
        appointmentId: 'appt-99',
        razorpayOrderId: 'order_test_99',
        razorpayPaymentId: 'pay_rzp_99',
        razorpaySignature: 'sig_99',
      });
    });

    expect(await screen.findByText(/Appointment Confirmed & Paid/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Payment Receipt/i })).toHaveAttribute(
      'href',
      '/patient/payments',
    );
  });

  it('supports checking uncertain payment status and releasing unpaid hold', async () => {
    getBookingDetailMock.mockResolvedValue(
      makeBookingDetail({
        payment: {
          id: 'pay-1',
          status: 'CREATED',
          amountPaise: 75000,
          currency: 'INR',
          razorpayOrderId: 'order_pending',
        },
      }),
    );
    reconcilePaymentMock.mockResolvedValue({
      paymentId: 'pay-1',
      appointmentId: 'appt-99',
      appointmentStatus: 'PENDING_PAYMENT',
      paymentStatus: 'CREATED',
      reconciled: false,
      message: 'No completed payment recorded on this order yet.',
    });
    releaseBookingMock.mockResolvedValue({ released: true });

    render(<PatientBookingReviewClient appointmentId="appt-99" />);

    const checkBtn = await screen.findByRole('button', { name: /Check Payment Status/i });
    fireEvent.click(checkBtn);
    await waitFor(() => expect(reconcilePaymentMock).toHaveBeenCalledWith('appt-99'));

    fireEvent.click(screen.getByRole('button', { name: /Cancel Hold & Change Slot/i }));
    await waitFor(() => expect(releaseBookingMock).toHaveBeenCalledWith('appt-99'));
    expect(pushMock).toHaveBeenCalledWith('/doctors/dr-rohan-cardio');
  });

  it('handles checkout modal dismissal, failed payment event, and failed verification callback recovery', async () => {
    getBookingDetailMock.mockResolvedValue(makeBookingDetail());
    createOrderMock.mockResolvedValue({
      paymentId: 'pay-1',
      appointmentId: 'appt-99',
      bookingReference: 'HMS-20261220-ABC123',
      razorpayOrderId: 'order_fail_case',
      razorpayKeyId: 'rzp_test_key',
      amountPaise: 75000,
      currency: 'INR',
      mode: 'test',
      status: 'CREATED',
      alreadyCaptured: false,
      prefill: { name: 'Patient', email: 'pat@hms.test', contact: null },
    });
    loadRazorpayMock.mockResolvedValue(true);
    reportFailureMock.mockResolvedValue({});

    let capturedFailHandler: ((p: { error?: { code?: string; description?: string } }) => void) | undefined;
    let capturedDismiss: (() => void) | undefined;

    class MockRazorpayFailureAndDismiss {
      private opts: {
        handler: (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
        modal?: { ondismiss?: () => void };
      };
      constructor(opts: {
        handler: (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
        modal?: { ondismiss?: () => void };
      }) {
        this.opts = opts;
        capturedDismiss = opts.modal?.ondismiss;
      }
      on(event: string, cb: (p: { error?: { code?: string; description?: string } }) => void) {
        if (event === 'payment.failed') {
          capturedFailHandler = cb;
        }
      }
      open() {
        capturedDismiss?.();
        capturedFailHandler?.({
          error: { code: 'GATEWAY_ERROR', description: 'Bank declined transaction' },
        });
      }
    }
    window.Razorpay = MockRazorpayFailureAndDismiss as unknown as typeof window.Razorpay;

    render(<PatientBookingReviewClient appointmentId="appt-99" />);
    const payButton = await screen.findByRole('button', { name: /Proceed to Payment/i });
    fireEvent.click(payButton);

    await waitFor(() => {
      expect(toastInfoMock).toHaveBeenCalledWith(
        'Payment checkout closed',
        expect.stringMatching(/Check Payment Status/i),
      );
      expect(reportFailureMock).toHaveBeenCalledWith({
        appointmentId: 'appt-99',
        razorpayOrderId: 'order_fail_case',
        code: 'GATEWAY_ERROR',
        description: 'Bank declined transaction',
      });
    });

    // Simulate payment succeeding inside checkout while /verify callback throws network error -> error guidance shown
    verifyPaymentMock.mockRejectedValueOnce(new Error('Network timeout during verify'));
    class MockRazorpayCallbackFail {
      private opts: {
        handler: (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
      };
      constructor(opts: {
        handler: (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
      }) {
        this.opts = opts;
      }
      on() {}
      open() {
        this.opts.handler({
          razorpay_order_id: 'order_fail_case',
          razorpay_payment_id: 'pay_net_err',
          razorpay_signature: 'sig_ok',
        });
      }
    }
    window.Razorpay = MockRazorpayCallbackFail as unknown as typeof window.Razorpay;
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Payment/i }));

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        'Payment verification error',
        expect.stringMatching(/Check Payment Status/i),
      );
    });
  });
});
