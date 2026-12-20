import { describe, expect, it } from 'vitest';
import { assertWorkerProductionConfig, workerEnv } from '../src/config';

describe('Worker Production Configuration Guardrails', () => {
  it('allows non-production configs without blocking on optional provider credentials', () => {
    expect(() =>
      assertWorkerProductionConfig({
        ...workerEnv,
        NODE_ENV: 'development',
        RAZORPAY_MODE: 'live',
        RAZORPAY_LIVE_KEY_ID: '',
      }),
    ).not.toThrow();
  });

  it('requires live Razorpay credentials in production when RAZORPAY_MODE=live', () => {
    expect(() =>
      assertWorkerProductionConfig({
        ...workerEnv,
        NODE_ENV: 'production',
        RAZORPAY_MODE: 'live',
        RAZORPAY_LIVE_KEY_ID: 'rzp_test_invalid',
        RAZORPAY_LIVE_KEY_SECRET: 'secret',
        SMS_PROVIDER: 'none',
        WHATSAPP_PROVIDER: 'none',
      }),
    ).toThrow(/Worker RAZORPAY_MODE=live/);

    expect(() =>
      assertWorkerProductionConfig({
        ...workerEnv,
        NODE_ENV: 'production',
        RAZORPAY_MODE: 'live',
        RAZORPAY_LIVE_KEY_ID: 'rzp_live_valid',
        RAZORPAY_LIVE_KEY_SECRET: 'secret',
        SMS_PROVIDER: 'none',
        WHATSAPP_PROVIDER: 'none',
      }),
    ).not.toThrow();
  });

  it('requires provider credentials when Twilio SMS, Webhook SMS, or Meta WhatsApp is active in production', () => {
    expect(() =>
      assertWorkerProductionConfig({
        ...workerEnv,
        NODE_ENV: 'production',
        RAZORPAY_MODE: 'test',
        SMS_PROVIDER: 'twilio',
        TWILIO_ACCOUNT_SID: '',
      }),
    ).toThrow(/SMS_PROVIDER=twilio/);

    expect(() =>
      assertWorkerProductionConfig({
        ...workerEnv,
        NODE_ENV: 'production',
        RAZORPAY_MODE: 'test',
        SMS_PROVIDER: 'webhook',
        SMS_WEBHOOK_URL: '',
      }),
    ).toThrow(/SMS_PROVIDER=webhook/);

    expect(() =>
      assertWorkerProductionConfig({
        ...workerEnv,
        NODE_ENV: 'production',
        RAZORPAY_MODE: 'test',
        SMS_PROVIDER: 'none',
        WHATSAPP_PROVIDER: 'meta',
        WHATSAPP_META_ACCESS_TOKEN: '',
        WHATSAPP_META_PHONE_NUMBER_ID: '',
      }),
    ).toThrow(/WHATSAPP_PROVIDER=meta/);
  });
});
