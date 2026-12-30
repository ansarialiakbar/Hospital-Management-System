import type { AppointmentStatus, PaymentStatus, RefundStatus } from './enums';
import type { DoctorProfile } from './auth';

export interface SpecializationItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  doctorCount?: number;
}

export interface CatalogServiceItem {
  id: string;
  name: string;
  description: string | null;
}

export interface DoctorQualificationItem {
  id: string;
  doctorId: string;
  degree: string;
  institution: string;
  yearCompleted: number | null;
}

export interface DoctorSpecializationItem {
  specializationId: string;
  name: string;
  slug: string;
  isPrimary: boolean;
}

export interface DoctorServiceItem {
  id: string;
  doctorId: string;
  catalogServiceId: string | null;
  name: string;
  description: string | null;
  durationMins: number | null;
  feePaise: number | null;
  isActive: boolean;
}

export interface DoctorFullProfile extends DoctorProfile {
  qualifications: DoctorQualificationItem[];
  specializations: DoctorSpecializationItem[];
  services: DoctorServiceItem[];
}

export interface DoctorAppointmentPatientInfo {
  id: string;
  fullName: string;
  gender: string | null;
  preferredLanguage: string;
}

export interface DoctorAppointmentItem {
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
  cancelledAt?: string | null;
  serviceName: string | null;
  paymentStatus?: PaymentStatus | null;
  refundStatus?: RefundStatus | null;
  refundAmountPaise?: number;
  patient: DoctorAppointmentPatientInfo;
}

export interface DoctorDashboardOverview {
  doctor: DoctorFullProfile;
  stats: {
    todayAppointments: number;
    upcomingAppointments: number;
    completedAppointments: number;
    totalEarnedPaise: number;
  };
  todaySchedule: DoctorAppointmentItem[];
  upcomingAppointments: DoctorAppointmentItem[];
}

export interface DoctorCatalogData {
  specializations: SpecializationItem[];
  services: CatalogServiceItem[];
}

export interface PublicDoctorSummary {
  id: string;
  slug: string;
  fullName: string;
  profilePhotoUrl: string | null;
  primarySpecialization: string | null;
  specializations: string[];
  experienceYears: number;
  consultationFeePaise: number;
  consultationDurationMins: number;
  languagesSpoken: string[];
  clinicName: string;
  city: string;
  state: string;
  isAcceptingBookings: boolean;
  nextAvailableSlotUtc: string | null;
  availableSlotsNext7Days: number;
}

export interface AvailableDateSummary {
  date: string;
  availableCount: number;
}

export interface PublicDoctorDetail extends PublicDoctorSummary {
  bio: string | null;
  expertise: string[];
  clinicAddress: string;
  postalCode: string | null;
  timezone: string;
  qualifications: DoctorQualificationItem[];
  services: DoctorServiceItem[];
  availableDates: AvailableDateSummary[];
}
