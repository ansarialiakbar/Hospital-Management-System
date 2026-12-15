export const USER_ROLES = ['PATIENT', 'DOCTOR', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DOCTOR_APPROVAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
] as const;
export type DoctorApprovalStatus = (typeof DOCTOR_APPROVAL_STATUSES)[number];

export const AVAILABILITY_TYPES = [
  'WEEKLY_RECURRING',
  'EXTRA_HOURS',
  'BLOCKED_DATE',
  'HOLIDAY',
] as const;
export type AvailabilityType = (typeof AVAILABILITY_TYPES)[number];

export const SLOT_STATUSES = [
  'AVAILABLE',
  'HELD',
  'BOOKED',
  'BLOCKED',
  'CANCELLED',
] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

export const APPOINTMENT_STATUSES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ARRIVED',
  'IN_CONSULTATION',
  'COMPLETED',
  'CANCELLED_BY_PATIENT',
  'CANCELLED_BY_DOCTOR',
  'NO_SHOW',
  'EXPIRED',
  'RESCHEDULED',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'REFUND_PENDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const REFUND_STATUSES = ['INITIATED', 'PROCESSED', 'FAILED'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const WEBHOOK_PROCESSING_STATUSES = [
  'RECEIVED',
  'PROCESSED',
  'IGNORED',
  'FAILED',
] as const;
export type WebhookProcessingStatus = (typeof WEBHOOK_PROCESSING_STATUSES)[number];

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = [
  'PENDING',
  'PROCESSING',
  'SENT',
  'FAILED',
  'READ',
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
