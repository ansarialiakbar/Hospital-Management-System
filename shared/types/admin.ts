import type {
  AppointmentStatus,
  DoctorApprovalStatus,
  PaymentStatus,
  RefundStatus,
  UserRole,
} from './enums';
import type { DoctorProfile } from './auth';
import type { RefundSummary } from './payment';

export const ISSUE_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export interface AdminDoctorItem extends DoctorProfile {
  email: string;
  phone: string | null;
  userIsActive: boolean;
  primarySpecialization: string | null;
  totalAppointments: number;
}

export interface AdminPatientItem {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  gender: string | null;
  city: string | null;
  state: string | null;
  totalAppointments: number;
  totalPaidPaise: number;
  createdAt: string;
}

export interface AdminSpecializationItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  isActive: boolean;
  doctorCount: number;
  createdAt: string;
}

export interface AdminCatalogServiceItem {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  doctorCount: number;
  createdAt: string;
}

export interface AdminClinicItem {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  postalCode: string | null;
  phone: string | null;
  isActive: boolean;
  doctorCount: number;
  createdAt: string;
}

export interface AdminAppointmentItem {
  id: string;
  bookingReference: string;
  appointmentDate: string;
  scheduledStartUtc: string;
  scheduledEndUtc: string;
  status: AppointmentStatus;
  queueNumber: number | null;
  consultationFeePaise: number;
  cancellationReason: string | null;
  patientName: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  clinicName: string;
  paymentId: string | null;
  paymentStatus: PaymentStatus | null;
  paymentAmountPaise: number | null;
  refundStatus: RefundStatus | null;
  refundedAmountPaise: number;
  createdAt: string;
}

export interface AdminPaymentTransactionItem {
  id: string;
  appointmentId: string;
  bookingReference: string;
  patientName: string;
  patientEmail: string;
  doctorName: string;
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
  refundedAmountPaise: number;
  refunds: RefundSummary[];
}

export interface AdminRefundItem {
  id: string;
  paymentId: string;
  appointmentId: string;
  bookingReference: string;
  appointmentStatus: AppointmentStatus;
  patientName: string;
  patientEmail: string;
  doctorName: string;
  razorpayRefundId: string | null;
  razorpayPaymentId: string | null;
  amountPaise: number;
  paymentAmountPaise: number;
  status: RefundStatus;
  paymentStatus: PaymentStatus;
  reason: string;
  processedAt: string | null;
  createdAt: string;
}

export interface AdminIssueItem {
  id: string;
  reportedByUserId: string;
  reporterName: string;
  reporterEmail: string;
  reporterRole: UserRole;
  appointmentId: string | null;
  bookingReference: string | null;
  category: string;
  subject: string;
  description: string;
  status: IssueStatus;
  resolutionNotes: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminAuditLogItem {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export interface AdminDashboardStats {
  totalPatients: number;
  activePatients: number;
  totalDoctors: number;
  approvedDoctors: number;
  pendingDoctors: number;
  totalClinics: number;
  totalSpecializations: number;
  totalServices: number;
  totalAppointments: number;
  todayAppointments: number;
  confirmedAppointments: number;
  cancelledAppointments: number;
  totalRevenuePaise: number;
  refundedTotalPaise: number;
  pendingRefundsCount: number;
  openIssuesCount: number;
}

export interface AdminDashboardOverview {
  stats: AdminDashboardStats;
  pendingDoctorApprovals: AdminDoctorItem[];
  recentIssues: AdminIssueItem[];
  recentAuditLogs: AdminAuditLogItem[];
}

export type AdminDoctorApprovalStatusFilter = DoctorApprovalStatus;

export interface PublicContactSettings {
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
}
