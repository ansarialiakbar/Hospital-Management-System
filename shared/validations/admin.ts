import { z } from 'zod';
import { APPOINTMENT_STATUSES, PAYMENT_STATUSES, REFUND_STATUSES } from '../types/enums';
import { ISSUE_STATUSES } from '../types/admin';

export const adminListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminUserStatusUpdateSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const adminDoctorStatusUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  isAcceptingBookings: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});

export const adminCreateSpecializationSchema = z.object({
  name: z.string().trim().min(2, 'Specialization name is required').max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  icon: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const adminUpdateSpecializationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  icon: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const adminCreateServiceCatalogSchema = z.object({
  name: z.string().trim().min(2, 'Service name is required').max(150),
  description: z.string().trim().max(1000).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const adminUpdateServiceCatalogSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const adminCreateClinicSchema = z.object({
  name: z.string().trim().min(2, 'Clinic name is required').max(180),
  address: z.string().trim().min(5, 'Clinic address is required').max(500),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  postalCode: z.string().trim().max(20).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const adminUpdateClinicSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  address: z.string().trim().min(5).max(500).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const adminAppointmentsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminCancelAppointmentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(500),
  initiateRefund: z.boolean().default(true),
});

export const adminPaymentsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(PAYMENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminRefundsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(REFUND_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminIssuesQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(ISSUE_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminUpdateIssueSchema = z.object({
  status: z.enum(ISSUE_STATUSES),
  resolutionNotes: z.string().trim().max(1500).nullable().optional(),
});

export const createReportedIssueSchema = z.object({
  appointmentId: z.string().uuid('Invalid appointment ID').nullable().optional(),
  category: z.string().trim().min(2, 'Category is required').max(80),
  subject: z.string().trim().min(3, 'Subject is required').max(200),
  description: z.string().trim().min(10, 'Please describe the issue in detail').max(3000),
});

const optionalContactPhoneSchema = z
  .string()
  .trim()
  .max(25, 'Phone number must be 25 characters or fewer')
  .refine(
    (val) => val === '' || /^\+?[0-9()\-\s]{7,25}$/.test(val),
    'Enter a valid phone number (7–25 digits, spaces, +, -, or parentheses)',
  )
  .nullable()
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

const optionalContactEmailSchema = z
  .string()
  .trim()
  .max(180, 'Email must be 180 characters or fewer')
  .refine(
    (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    'Enter a valid support email address',
  )
  .nullable()
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

const optionalContactAddressSchema = z
  .string()
  .trim()
  .max(300, 'Address must be 300 characters or fewer')
  .nullable()
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

export const adminUpdateContactSettingsSchema = z.object({
  phone: optionalContactPhoneSchema,
  whatsapp: optionalContactPhoneSchema,
  email: optionalContactEmailSchema,
  address: optionalContactAddressSchema,
});

export type AdminListQueryInput = z.infer<typeof adminListQuerySchema>;
export type AdminUserStatusUpdateInput = z.infer<typeof adminUserStatusUpdateSchema>;
export type AdminDoctorStatusUpdateInput = z.infer<typeof adminDoctorStatusUpdateSchema>;
export type AdminCreateSpecializationInput = z.infer<typeof adminCreateSpecializationSchema>;
export type AdminUpdateSpecializationInput = z.infer<typeof adminUpdateSpecializationSchema>;
export type AdminCreateServiceCatalogInput = z.infer<typeof adminCreateServiceCatalogSchema>;
export type AdminUpdateServiceCatalogInput = z.infer<typeof adminUpdateServiceCatalogSchema>;
export type AdminCreateClinicInput = z.infer<typeof adminCreateClinicSchema>;
export type AdminUpdateClinicInput = z.infer<typeof adminUpdateClinicSchema>;
export type AdminAppointmentsQueryInput = z.infer<typeof adminAppointmentsQuerySchema>;
export type AdminCancelAppointmentInput = z.infer<typeof adminCancelAppointmentSchema>;
export type AdminPaymentsQueryInput = z.infer<typeof adminPaymentsQuerySchema>;
export type AdminRefundsQueryInput = z.infer<typeof adminRefundsQuerySchema>;
export type AdminIssuesQueryInput = z.infer<typeof adminIssuesQuerySchema>;
export type AdminUpdateIssueInput = z.infer<typeof adminUpdateIssueSchema>;
export type CreateReportedIssueInput = z.infer<typeof createReportedIssueSchema>;
export type AdminUpdateContactSettingsInput = z.infer<typeof adminUpdateContactSettingsSchema>;
