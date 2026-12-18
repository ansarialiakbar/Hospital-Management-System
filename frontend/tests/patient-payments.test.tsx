import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PatientPaymentsPage from '../src/app/patient/payments/page';

const { listPaymentsMock, getReceiptMock, downloadReceiptHtmlMock } = vi.hoisted(() => ({
  listPaymentsMock: vi.fn(),
  getReceiptMock: vi.fn(),
  downloadReceiptHtmlMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/patient/payments',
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
      user: { id: 'u1', email: 'rahul@gmail.com', role: 'PATIENT', isActive: true },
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
    listPayments: listPaymentsMock,
    getReceipt: getReceiptMock,
    downloadReceiptHtml: downloadReceiptHtmlMock,
  },
}));

describe('Patient Payments & Receipts UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays both future appointment date and payment date along with receipt number', async () => {
    listPaymentsMock.mockResolvedValue({
      items: [
        {
          id: 'pay-1',
          appointmentId: 'appt-1',
          bookingReference: 'HMS-20261221-JYJDCV',
          doctorName: 'Dr. Ali Akbar',
          specialization: 'Neurology',
          clinicName: 'City Heart',
          appointmentDate: '2026-12-21',
          razorpayOrderId: 'order_UDb0rf59bbzspS',
          razorpayPaymentId: 'pay_UDb1NFFishidoW',
          amountPaise: 50000,
          currency: 'INR',
          status: 'CAPTURED',
          method: 'upi',
          receiptNumber: 'RCP-20261221-N4YSDJ',
          capturedAt: '2026-12-18T17:42:00.000Z',
          createdAt: '2026-12-18T17:42:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    getReceiptMock.mockResolvedValue({
      receiptNumber: 'RCP-20261221-N4YSDJ',
      issuedAt: '2026-12-18T17:42:00.000Z',
      bookingReference: 'HMS-20261221-JYJDCV',
      patientName: 'Rahul Kumar',
      patientEmail: 'rahul@gmail.com',
      doctorName: 'Dr. Ali Akbar',
      specialization: 'Neurology',
      clinicName: 'City Heart',
      clinicAddress: 'Gola bazar near police station',
      appointmentDate: '2026-12-21',
      scheduledStartUtc: '2026-12-21T03:30:00.000Z',
      timezone: 'Asia/Kolkata',
      amountPaise: 50000,
      currency: 'INR',
      paymentStatus: 'CAPTURED',
      paymentMethod: 'upi',
      razorpayOrderId: 'order_UDb0rf59bbzspS',
      razorpayPaymentId: 'pay_UDb1NFFishidoW',
    });

    downloadReceiptHtmlMock.mockResolvedValue(undefined);

    render(<PatientPaymentsPage />);

    expect(await screen.findByText('HMS-20261221-JYJDCV')).toBeInTheDocument();
    expect(screen.getByText('RCP-20261221-N4YSDJ')).toBeInTheDocument();
    expect(screen.getByText('Appointment Date')).toBeInTheDocument();
    expect(screen.getByText('Payment Date')).toBeInTheDocument();
    expect(screen.getByText(/21 Dec/i)).toBeInTheDocument();
    expect(screen.getByText(/18 Dec/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /View/i }));
    expect(await screen.findByText('Payment Receipt')).toBeInTheDocument();
    expect(screen.getByText('pay_UDb1NFFishidoW')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Download Receipt/i }));
    await waitFor(() => {
      expect(downloadReceiptHtmlMock).toHaveBeenCalledWith('pay-1', 'RCP-20261221-N4YSDJ');
    });
  });
});
