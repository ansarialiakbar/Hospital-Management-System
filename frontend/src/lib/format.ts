import type { AppointmentStatus, PaymentStatus, RefundStatus } from '@hms/shared';

export function formatCurrencyFromPaise(amountPaise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format(amountPaise / 100);
}

export function formatAppointmentDate(isoUtc: string, timeZone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(isoUtc));
}

export function formatAppointmentTimeRange(
  startUtc: string,
  endUtc: string,
  timeZone = 'Asia/Kolkata',
): string {
  const fmt = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  });
  return `${fmt.format(new Date(startUtc))} – ${fmt.format(new Date(endUtc))}`;
}

export function getAppointmentStatusMeta(status: AppointmentStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'CONFIRMED':
      return { label: 'Confirmed', badgeClass: 'bg-teal-100 text-teal-800' };
    case 'PENDING_PAYMENT':
      return { label: 'Payment Pending', badgeClass: 'bg-amber-100 text-amber-800' };
    case 'ARRIVED':
      return { label: 'Checked In', badgeClass: 'bg-sky-100 text-sky-800' };
    case 'IN_CONSULTATION':
      return { label: 'In Consultation', badgeClass: 'bg-indigo-100 text-indigo-800' };
    case 'COMPLETED':
      return { label: 'Completed', badgeClass: 'bg-emerald-100 text-emerald-800' };
    case 'CANCELLED_BY_PATIENT':
      return { label: 'Cancelled by You', badgeClass: 'bg-rose-100 text-rose-800' };
    case 'CANCELLED_BY_DOCTOR':
      return { label: 'Cancelled by Doctor', badgeClass: 'bg-rose-100 text-rose-800' };
    case 'NO_SHOW':
      return { label: 'No Show', badgeClass: 'bg-slate-200 text-slate-700' };
    case 'EXPIRED':
      return { label: 'Expired', badgeClass: 'bg-slate-200 text-slate-600' };
    case 'RESCHEDULED':
      return { label: 'Rescheduled', badgeClass: 'bg-purple-100 text-purple-800' };
  }
}

export function getPaymentStatusMeta(status: PaymentStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'CAPTURED':
      return { label: 'Paid', badgeClass: 'bg-emerald-100 text-emerald-800' };
    case 'CREATED':
    case 'AUTHORIZED':
      return { label: 'Pending', badgeClass: 'bg-amber-100 text-amber-800' };
    case 'FAILED':
      return { label: 'Failed', badgeClass: 'bg-rose-100 text-rose-800' };
    case 'REFUND_PENDING':
      return { label: 'Refund Pending', badgeClass: 'bg-amber-100 text-amber-800' };
    case 'PARTIALLY_REFUNDED':
      return { label: 'Partially Refunded', badgeClass: 'bg-sky-100 text-sky-800' };
    case 'REFUNDED':
      return { label: 'Refunded', badgeClass: 'bg-slate-200 text-slate-700' };
  }
}

export function getRefundStatusMeta(status: RefundStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'INITIATED':
      return { label: 'Refund Pending', badgeClass: 'bg-amber-100 text-amber-800' };
    case 'PROCESSED':
      return { label: 'Refund Processed', badgeClass: 'bg-emerald-100 text-emerald-800' };
    case 'FAILED':
      return { label: 'Refund Failed', badgeClass: 'bg-rose-100 text-rose-800' };
  }
}
