import type { AppointmentStatus, PaymentStatus } from './enums';
import type { RefundSummary } from './payment';

export interface AppointmentStatusHistoryItem {
  id: string;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus;
  reason: string | null;
  createdAt: string;
}

export interface BookingReservationResponse {
  id: string;
  bookingReference: string;
  status: AppointmentStatus;
  appointmentDate: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  estimatedDurationMins: number;
  consultationFeePaise: number;
  reasonForVisit: string | null;
  reservationExpiresAt: string | null;
  doctor: {
    id: string;
    slug: string;
    fullName: string;
    primarySpecialization: string | null;
    clinicName: string;
    clinicAddress: string;
    city: string;
    state: string;
    timezone: string;
  };
  service: {
    id: string;
    name: string;
    durationMins: number | null;
    feePaise: number | null;
  } | null;
}

export interface BookingDetailResponse extends BookingReservationResponse {
  queueNumber: number | null;
  history: AppointmentStatusHistoryItem[];
  payment: {
    id: string;
    status: PaymentStatus;
    amountPaise: number;
    currency: string;
    razorpayOrderId: string;
  } | null;
  refunds?: RefundSummary[];
}
