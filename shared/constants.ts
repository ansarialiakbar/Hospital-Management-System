export const BOOKING_HOLD_TTL_MINUTES = 10;
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_CURRENCY = 'INR';

export const CANCELLATION_POLICY = {
  FULL_REFUND_HOURS_BEFORE: 24,
  PARTIAL_REFUND_HOURS_BEFORE: 4,
  PARTIAL_REFUND_PERCENTAGE: 50,
  RESCHEDULE_CUTOFF_HOURS_BEFORE: 4,
} as const;

export const AUTH_COOKIE_NAMES = {
  ACCESS_TOKEN: 'hms_access_token',
  REFRESH_TOKEN: 'hms_refresh_token',
} as const;

export const PASSWORD_POLICY = {
  MIN_LENGTH: 8,
  MAX_LENGTH: 128,
} as const;

export const QUEUE_NAMES = {
  NOTIFICATIONS: 'notifications',
  BOOKING_EXPIRY: 'booking-expiry',
  PAYMENT_RECONCILIATION: 'payment-reconciliation',
} as const;
