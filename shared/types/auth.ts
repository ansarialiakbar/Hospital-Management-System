import type { DoctorApprovalStatus, UserRole } from './enums';

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
}

export interface PatientProfile {
  id: string;
  userId: string;
  fullName: string;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  preferredLanguage: string;
}

export interface DoctorProfile {
  id: string;
  userId: string;
  slug: string;
  fullName: string;
  profilePhotoUrl: string | null;
  registrationNumber: string;
  bio: string | null;
  expertise: string[];
  experienceYears: number;
  consultationFeePaise: number;
  consultationDurationMins: number;
  languagesSpoken: string[];
  clinicName: string;
  clinicAddress: string;
  city: string;
  state: string;
  postalCode: string | null;
  timezone: string;
  approvalStatus: DoctorApprovalStatus;
  approvedAt: string | null;
  rejectionReason: string | null;
  isAcceptingBookings: boolean;
}

export interface AuthMeResponse {
  user: AuthUser;
  patientProfile: PatientProfile | null;
  doctorProfile: DoctorProfile | null;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}
