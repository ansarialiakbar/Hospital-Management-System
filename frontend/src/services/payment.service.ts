import type {
  CreatePaymentOrderResponse,
  PaymentFailureReportInput,
  PaymentReconciliationResponse,
  VerifyPaymentResponse,
  VerifyRazorpayPaymentInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const paymentService = {
  createOrder(appointmentId: string) {
    return apiFetch<CreatePaymentOrderResponse>('/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ appointmentId }),
    });
  },
  verifyPayment(input: VerifyRazorpayPaymentInput) {
    return apiFetch<VerifyPaymentResponse>('/payments/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  reportFailure(input: PaymentFailureReportInput) {
    return apiFetch<PaymentReconciliationResponse>('/payments/failure', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  reconcile(appointmentId: string) {
    return apiFetch<PaymentReconciliationResponse>(`/payments/${appointmentId}/reconcile`, {
      method: 'POST',
    });
  },
};
