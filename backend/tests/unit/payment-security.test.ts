import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { env, getRazorpayCredentials } from '../../src/config/env';
import {
  HttpRazorpayGateway,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from '../../src/modules/payments/razorpay.gateway';

describe('Razorpay Signature Verification & Credential Guards', () => {
  const origMode = env.RAZORPAY_MODE;
  const origTestId = env.RAZORPAY_TEST_KEY_ID;
  const origTestSecret = env.RAZORPAY_TEST_KEY_SECRET;
  const origLiveId = env.RAZORPAY_LIVE_KEY_ID;

  afterEach(() => {
    env.RAZORPAY_MODE = origMode;
    env.RAZORPAY_TEST_KEY_ID = origTestId;
    env.RAZORPAY_TEST_KEY_SECRET = origTestSecret;
    env.RAZORPAY_LIVE_KEY_ID = origLiveId;
  });

  it('verifies checkout HMAC-SHA256 signatures accurately and rejects tampering', () => {
    const keySecret = 'test_secret_123456';
    const orderId = 'order_Test123';
    const paymentId = 'pay_Test456';
    const validSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      verifyCheckoutSignature({
        orderId,
        paymentId,
        signature: validSig,
        keySecret,
      }),
    ).toBe(true);

    expect(
      verifyCheckoutSignature({
        orderId: 'order_Other999',
        paymentId,
        signature: validSig,
        keySecret,
      }),
    ).toBe(false);

    expect(
      verifyCheckoutSignature({
        orderId,
        paymentId,
        signature: `${validSig.slice(0, -1)}0`,
        keySecret,
      }),
    ).toBe(false);

    expect(
      verifyCheckoutSignature({
        orderId,
        paymentId,
        signature: validSig,
        keySecret: '',
      }),
    ).toBe(false);
  });

  it('verifies raw webhook body signatures without accepting mutated JSON whitespace', () => {
    const webhookSecret = 'whsec_test_987654';
    const rawBody = Buffer.from('{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1"}}}}', 'utf8');
    const validSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

    expect(
      verifyWebhookSignature({
        rawBody,
        signature: validSig,
        webhookSecret,
      }),
    ).toBe(true);

    // Mutated whitespace alters the raw bytes so signature check MUST fail
    const mutatedBody = Buffer.from(
      '{"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_1"}}}}',
      'utf8',
    );
    expect(
      verifyWebhookSignature({
        rawBody: mutatedBody,
        signature: validSig,
        webhookSecret,
      }),
    ).toBe(false);
  });

  it('prevents Test vs Live Razorpay credential mixups', () => {
    env.RAZORPAY_MODE = 'test';
    env.RAZORPAY_TEST_KEY_ID = 'rzp_live_wrong_mode';
    expect(() => getRazorpayCredentials()).toThrow(/must be a test key/i);

    env.RAZORPAY_MODE = 'live';
    env.RAZORPAY_LIVE_KEY_ID = 'rzp_test_wrong_mode';
    expect(() => getRazorpayCredentials()).toThrow(/must be a live key/i);
  });

  it('fails closed when gateway API credentials are unconfigured', async () => {
    env.RAZORPAY_MODE = 'test';
    env.RAZORPAY_TEST_KEY_ID = '';
    env.RAZORPAY_TEST_KEY_SECRET = '';
    const gateway = new HttpRazorpayGateway();

    await expect(
      gateway.createOrder({
        amountPaise: 50000,
        currency: 'INR',
        receipt: 'HMS-20261220-TEST01',
      }),
    ).rejects.toMatchObject({
      code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
      statusCode: 503,
    });
  });
});
