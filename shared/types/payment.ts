import type { AppointmentStatus, PaymentStatus, RefundStatus } from './enums';

export interface CreatePaymentOrderResponse {
  paymentId: string;
  appointmentId: string;
  bookingReference: string;
  razorpayOrderId: string;
  razorpayKeyId: string;
  amountPaise: number;
  currency: string;
  mode: 'test' | 'live';
  status: PaymentStatus;
  alreadyCaptured: boolean;
  prefill: {
    name: string;
    email: string;
    contact: string | null;
  };
}

export interface VerifyPaymentResponse {
  paymentId: string;
  appointmentId: string;
  appointmentStatus: AppointmentStatus;
  paymentStatus: PaymentStatus;
  receiptNumber: string | null;
  verified: boolean;
}

export interface PaymentReconciliationResponse {
  paymentId: string;
  appointmentId: string;
  appointmentStatus: AppointmentStatus;
  paymentStatus: PaymentStatus;
  reconciled: boolean;
  message: string;
}

export interface RefundSummary {
  id: string;
  paymentId: string;
  appointmentId: string;
  razorpayRefundId: string | null;
  amountPaise: number;
  status: RefundStatus;
  reason: string;
  processedAt: string | null;
  createdAt: string;
}
