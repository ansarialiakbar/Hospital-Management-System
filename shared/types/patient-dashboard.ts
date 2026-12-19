import type {
  AppointmentStatus,
  NotificationChannel,
  NotificationStatus,
  PaymentStatus,
  RefundStatus,
} from './enums';
import type { RefundSummary } from './payment';

export interface PatientAppointmentDoctorInfo {
  id: string;
  slug: string;
  fullName: string;
  specialization: string | null;
  clinicName: string;
  clinicAddress: string;
  city: string;
  state: string;
  timezone: string;
}

export interface PatientAppointmentPaymentInfo {
  id: string;
  status: PaymentStatus;
  amountPaise: number;
  currency: string;
  receiptNumber: string | null;
  latestRefundStatus?: RefundStatus | null;
  refundedAmountPaise?: number;
  razorpayRefundId?: string | null;
}

export type CancellationRefundTier = 'FULL_REFUND' | 'PARTIAL_REFUND' | 'NO_REFUND' | 'UNPAID';

export interface CancellationPolicyPreview {
  appointmentId: string;
  appointmentStatus: AppointmentStatus;
  canCancel: boolean;
  paidAmountPaise: number;
  alreadyRefundedPaise: number;
  hoursBeforeStart: number;
  refundPercentage: number;
  refundAmountPaise: number;
  tierLabel: CancellationRefundTier;
  slotWillBeReleased: boolean;
  policySummary: string;
}

export interface CancelAppointmentOutcome {
  appointmentId: string;
  status: AppointmentStatus;
  refundTier: CancellationRefundTier;
  refundAmountPaise: number;
  refundId: string | null;
  refundStatus: RefundStatus | null;
  razorpayRefundId: string | null;
}

export interface AppointmentAuditEntry {
  id: string;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus;
  reason: string | null;
  changedByName: string | null;
  changedByRole: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AppointmentAuditDetail {
  appointmentId: string;
  bookingReference: string;
  status: AppointmentStatus;
  history: AppointmentAuditEntry[];
  refunds: RefundSummary[];
}

export interface PatientAppointmentItem {
  id: string;
  bookingReference: string;
  appointmentDate: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  status: AppointmentStatus;
  queueNumber: number | null;
  estimatedDurationMins: number;
  consultationFeePaise: number;
  reasonForVisit: string | null;
  cancellationReason: string | null;
  cancelledAt: string | null;
  doctor: PatientAppointmentDoctorInfo;
  payment: PatientAppointmentPaymentInfo | null;
}

export interface AvailableRescheduleSlot {
  id: string;
  slotDate: string;
  startTimeUtc: string;
  endTimeUtc: string;
}

export interface AvailableRescheduleSession {
  availabilityId: string;
  date: string;
  startTime: string;
  endTime: string;
  startTimeUtc: string;
  endTimeUtc: string;
  label: string;
}

export interface PatientPaymentItem {
  id: string;
  appointmentId: string;
  bookingReference: string;
  doctorName: string;
  specialization: string | null;
  clinicName: string;
  appointmentDate: string;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  amountPaise: number;
  currency: string;
  status: PaymentStatus;
  method: string | null;
  receiptNumber: string | null;
  capturedAt: string | null;
  createdAt: string;
  refundedAmountPaise?: number;
  refunds?: RefundSummary[];
}

export interface PatientReceiptData {
  receiptNumber: string;
  issuedAt: string;
  bookingReference: string;
  patientName: string;
  patientEmail: string;
  doctorName: string;
  specialization: string | null;
  clinicName: string;
  clinicAddress: string;
  appointmentDate: string;
  scheduledStartUtc: string;
  timezone: string;
  amountPaise: number;
  currency: string;
  paymentStatus: PaymentStatus;
  paymentMethod: string | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  refunds?: RefundSummary[];
}

export interface NotificationItem {
  id: string;
  appointmentId: string | null;
  channel: NotificationChannel;
  eventType: string;
  subject: string | null;
  body: string;
  status: NotificationStatus;
  readAt: string | null;
  createdAt: string;
}

export interface PatientDashboardOverview {
  patientName: string;
  stats: {
    upcomingAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    unreadNotifications: number;
    totalPaidPaise: number;
  };
  nextAppointment: PatientAppointmentItem | null;
  recentNotifications: NotificationItem[];
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
