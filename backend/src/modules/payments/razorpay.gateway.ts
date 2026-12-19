import crypto from 'node:crypto';
import { getRazorpayCredentials } from '../../config/env';
import { AppError } from '../../utils/errors';

export interface RazorpayOrderPayload {
  id: string;
  entity: 'order';
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: 'created' | 'attempted' | 'paid';
  notes?: Record<string, string>;
}

export interface RazorpayPaymentEntity {
  id: string;
  entity: 'payment';
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  order_id: string | null;
  method: string | null;
  captured: boolean;
  error_code: string | null;
  error_description: string | null;
}

export interface RazorpayRefundEntity {
  id: string;
  entity: 'refund';
  amount: number;
  currency: string;
  payment_id: string;
  status: 'pending' | 'processed' | 'failed';
  notes?: Record<string, string>;
}

export interface RazorpayGateway {
  getPublicConfig(): { keyId: string; mode: 'test' | 'live'; isConfigured: boolean };
  getKeySecret(): string;
  getWebhookSecret(): string;
  createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<RazorpayOrderPayload>;
  fetchPayment(paymentId: string): Promise<RazorpayPaymentEntity>;
  fetchOrderPayments(orderId: string): Promise<RazorpayPaymentEntity[]>;
  fetchRefund(refundId: string): Promise<RazorpayRefundEntity>;
  fetchPaymentRefunds(paymentId: string): Promise<RazorpayRefundEntity[]>;
  initiateRefund(input: {
    paymentId: string;
    amountPaise: number;
    notes?: Record<string, string>;
  }): Promise<RazorpayRefundEntity>;
}

function timingSafeHexEquals(expectedHex: string, providedHex: string): boolean {
  const normalizedExpected = expectedHex.trim().toLowerCase();
  const normalizedProvided = providedHex.trim().toLowerCase();
  if (!normalizedExpected || normalizedExpected.length !== normalizedProvided.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(normalizedExpected, 'utf8'),
    Buffer.from(normalizedProvided, 'utf8'),
  );
}

export function verifyCheckoutSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!params.keySecret) return false;
  const expected = crypto
    .createHmac('sha256', params.keySecret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');
  return timingSafeHexEquals(expected, params.signature);
}

export function verifyWebhookSignature(params: {
  rawBody: Buffer | string;
  signature: string;
  webhookSecret: string;
}): boolean {
  if (!params.webhookSecret || !params.signature) return false;
  const expected = crypto
    .createHmac('sha256', params.webhookSecret)
    .update(params.rawBody)
    .digest('hex');
  return timingSafeHexEquals(expected, params.signature);
}

export class HttpRazorpayGateway implements RazorpayGateway {
  private readonly baseUrl = 'https://api.razorpay.com/v1';

  getPublicConfig() {
    const creds = getRazorpayCredentials();
    return {
      keyId: creds.keyId,
      mode: creds.mode,
      isConfigured: Boolean(creds.keyId && creds.keySecret),
    };
  }

  getKeySecret(): string {
    return getRazorpayCredentials().keySecret;
  }

  getWebhookSecret(): string {
    return getRazorpayCredentials().webhookSecret;
  }

  private getAuthHeader(): string {
    const { keyId, keySecret, mode } = getRazorpayCredentials();
    if (!keyId || !keySecret) {
      throw new AppError(
        503,
        'PAYMENT_GATEWAY_NOT_CONFIGURED',
        `Razorpay ${mode.toUpperCase()} API credentials are not configured on the server.`,
      );
    }
    const token = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    return `Basic ${token}`;
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });

    const data = (await response.json().catch(() => null)) as
      | (T & { error?: { description?: string; code?: string } })
      | null;

    if (!response.ok || !data) {
      const desc = data?.error?.description ?? `Razorpay API returned status ${response.status}`;
      throw new AppError(502, 'RAZORPAY_API_ERROR', desc);
    }

    return data;
  }

  createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<RazorpayOrderPayload> {
    return this.requestJson<RazorpayOrderPayload>('/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        payment_capture: 1,
        notes: input.notes ?? {},
      }),
    });
  }

  fetchPayment(paymentId: string): Promise<RazorpayPaymentEntity> {
    return this.requestJson<RazorpayPaymentEntity>(`/payments/${encodeURIComponent(paymentId)}`);
  }

  async fetchOrderPayments(orderId: string): Promise<RazorpayPaymentEntity[]> {
    const res = await this.requestJson<{ items?: RazorpayPaymentEntity[] }>(
      `/orders/${encodeURIComponent(orderId)}/payments`,
    );
    return Array.isArray(res.items) ? res.items : [];
  }

  fetchRefund(refundId: string): Promise<RazorpayRefundEntity> {
    return this.requestJson<RazorpayRefundEntity>(`/refunds/${encodeURIComponent(refundId)}`);
  }

  async fetchPaymentRefunds(paymentId: string): Promise<RazorpayRefundEntity[]> {
    const res = await this.requestJson<{ items?: RazorpayRefundEntity[] }>(
      `/payments/${encodeURIComponent(paymentId)}/refunds`,
    );
    return Array.isArray(res.items) ? res.items : [];
  }

  initiateRefund(input: {
    paymentId: string;
    amountPaise: number;
    notes?: Record<string, string>;
  }): Promise<RazorpayRefundEntity> {
    return this.requestJson<RazorpayRefundEntity>(
      `/payments/${encodeURIComponent(input.paymentId)}/refund`,
      {
        method: 'POST',
        body: JSON.stringify({
          amount: input.amountPaise,
          notes: input.notes ?? {},
        }),
      },
    );
  }
}

export const defaultRazorpayGateway: RazorpayGateway = new HttpRazorpayGateway();
