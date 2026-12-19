export {
  getAppointmentStatusMeta,
  getDoctorApprovalStatusMeta,
  getPaymentStatusMeta,
  getRefundStatusMeta,
  getSlotStatusMeta,
  STATUS_TONE_CLASSES,
  type StatusMeta,
  type StatusTone,
} from './status-tokens';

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
