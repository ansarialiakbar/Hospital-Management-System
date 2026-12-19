import type {
  AppointmentStatus,
  DoctorApprovalStatus,
  PaymentStatus,
  RefundStatus,
  SlotStatus,
} from '@hms/shared';

export type StatusTone =
  | 'neutral'
  | 'teal'
  | 'navy'
  | 'success'
  | 'warning'
  | 'info'
  | 'destructive';

export interface StatusMeta {
  label: string;
  tone: StatusTone;
  badgeClass: string;
}

export const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'border border-slate-200 bg-slate-100 text-slate-700',
  teal: 'border border-teal-200 bg-teal-50 text-teal-800',
  navy: 'border border-slate-300 bg-navy/10 text-navy',
  success: 'border border-emerald-200 bg-emerald-50 text-emerald-800',
  warning: 'border border-amber-200 bg-amber-50 text-amber-900',
  info: 'border border-sky-200 bg-sky-50 text-sky-800',
  destructive: 'border border-red-200 bg-red-50 text-red-800',
};

function makeStatusMeta(label: string, tone: StatusTone): StatusMeta {
  return {
    label,
    tone,
    badgeClass: STATUS_TONE_CLASSES[tone],
  };
}

export function getAppointmentStatusMeta(status: AppointmentStatus): StatusMeta {
  switch (status) {
    case 'CONFIRMED':
      return makeStatusMeta('Confirmed', 'teal');
    case 'PENDING_PAYMENT':
      return makeStatusMeta('Payment Pending', 'warning');
    case 'ARRIVED':
      return makeStatusMeta('Checked In', 'info');
    case 'IN_CONSULTATION':
      return makeStatusMeta('In Consultation', 'navy');
    case 'COMPLETED':
      return makeStatusMeta('Completed', 'success');
    case 'CANCELLED_BY_PATIENT':
      return makeStatusMeta('Cancelled by You', 'destructive');
    case 'CANCELLED_BY_DOCTOR':
      return makeStatusMeta('Cancelled by Doctor', 'destructive');
    case 'NO_SHOW':
      return makeStatusMeta('No Show', 'neutral');
    case 'EXPIRED':
      return makeStatusMeta('Expired', 'neutral');
    case 'RESCHEDULED':
      return makeStatusMeta('Rescheduled', 'info');
  }
}

export function getPaymentStatusMeta(status: PaymentStatus): StatusMeta {
  switch (status) {
    case 'CAPTURED':
      return makeStatusMeta('Paid', 'success');
    case 'CREATED':
    case 'AUTHORIZED':
      return makeStatusMeta('Pending', 'warning');
    case 'FAILED':
      return makeStatusMeta('Failed', 'destructive');
    case 'REFUND_PENDING':
      return makeStatusMeta('Refund Pending', 'warning');
    case 'PARTIALLY_REFUNDED':
      return makeStatusMeta('Partially Refunded', 'info');
    case 'REFUNDED':
      return makeStatusMeta('Refunded', 'neutral');
  }
}

export function getRefundStatusMeta(status: RefundStatus): StatusMeta {
  switch (status) {
    case 'INITIATED':
      return makeStatusMeta('Refund Pending', 'warning');
    case 'PROCESSED':
      return makeStatusMeta('Refund Processed', 'success');
    case 'FAILED':
      return makeStatusMeta('Refund Failed', 'destructive');
  }
}

export function getDoctorApprovalStatusMeta(status: DoctorApprovalStatus): StatusMeta {
  switch (status) {
    case 'APPROVED':
      return makeStatusMeta('Approved', 'success');
    case 'PENDING':
      return makeStatusMeta('Pending Review', 'warning');
    case 'REJECTED':
      return makeStatusMeta('Rejected', 'destructive');
    case 'SUSPENDED':
      return makeStatusMeta('Suspended', 'destructive');
  }
}

export function getSlotStatusMeta(status: SlotStatus): StatusMeta {
  switch (status) {
    case 'AVAILABLE':
      return makeStatusMeta('Available', 'success');
    case 'HELD':
      return makeStatusMeta('Held', 'warning');
    case 'BOOKED':
      return makeStatusMeta('Booked', 'teal');
    case 'BLOCKED':
      return makeStatusMeta('Blocked', 'neutral');
    case 'CANCELLED':
      return makeStatusMeta('Cancelled', 'destructive');
  }
}
