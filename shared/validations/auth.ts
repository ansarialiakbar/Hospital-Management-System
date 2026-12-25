import { z } from 'zod';
import { PASSWORD_POLICY } from '../constants';

export const passwordSchema = z
  .string()
  .min(PASSWORD_POLICY.MIN_LENGTH, `Password must be at least ${PASSWORD_POLICY.MIN_LENGTH} characters`)
  .max(PASSWORD_POLICY.MAX_LENGTH, `Password must be at most ${PASSWORD_POLICY.MAX_LENGTH} characters`)
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one digit')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

export const optionalPhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid phone number (e.g., +919876543210)')
  .optional()
  .or(z.literal(''))
  .transform((val) => (val === '' ? undefined : val));

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address');

export const registerPatientSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  email: emailSchema,
  phone: optionalPhoneSchema,
  password: passwordSchema,
});

export const registerDoctorSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  email: emailSchema,
  phone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/, 'Valid phone number is required'),
  password: passwordSchema,
  registrationNumber: z.string().trim().min(3, 'Medical registration number is required').max(100),
  clinicName: z.string().trim().min(2, 'Clinic/Hospital name is required').max(180),
  clinicAddress: z.string().trim().min(5, 'Clinic address is required').max(500),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'State is required').max(100),
  postalCode: z.string().trim().max(20).optional(),
  consultationFeePaise: z.number().int().min(0).max(10_000_000),
  consultationDurationMins: z.number().int().min(5).max(180).default(15),
  experienceYears: z.number().int().min(0).max(80).default(0),
  bio: z.string().trim().max(2000).optional(),
  languagesSpoken: z.array(z.string().trim().min(1)).min(1).default(['English']),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(PASSWORD_POLICY.MAX_LENGTH),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'Invalid reset token'),
  newPassword: passwordSchema,
});

export const updatePatientProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: optionalPhoneSchema,
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
    .nullable()
    .optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).nullable().optional(),
  bloodGroup: z
    .enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])
    .nullable()
    .optional(),
  emergencyContactName: z.string().trim().max(150).nullable().optional(),
  emergencyContactPhone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid emergency contact phone')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  addressLine: z.string().trim().max(255).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  preferredLanguage: z.string().trim().max(30).optional(),
});

const DATA_IMAGE_URL_REGEX = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_DATA_IMAGE_URL_LENGTH = 650_000;

export const updateDoctorProfileSetupSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  profilePhotoUrl: z
    .string()
    .trim()
    .max(MAX_DATA_IMAGE_URL_LENGTH, 'Profile photo image must be under 475 KB')
    .refine((val) => {
      if (val === '') return true;
      if (/^https?:\/\//i.test(val)) return val.length <= 1000;
      return DATA_IMAGE_URL_REGEX.test(val);
    }, 'Profile photo must be a valid PNG/JPG/WebP upload or http(s) image URL')
    .nullable()
    .optional()
    .transform((val) => (val === '' ? null : val)),
  bio: z.string().trim().max(2000).nullable().optional(),
  expertise: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  experienceYears: z.number().int().min(0).max(80).optional(),
  consultationFeePaise: z.number().int().min(0).max(10_000_000).optional(),
  consultationDurationMins: z.number().int().min(5).max(180).optional(),
  languagesSpoken: z.array(z.string().trim().min(1).max(50)).min(1).max(20).optional(),
  clinicName: z.string().trim().min(2).max(180).optional(),
  clinicAddress: z.string().trim().min(5).max(500).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  isAcceptingBookings: z.boolean().optional(),
});

export const doctorApprovalDecisionSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
    rejectionReason: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.status === 'REJECTED' || data.status === 'SUSPENDED') && !data.rejectionReason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejectionReason'],
        message: 'Rejection or suspension reason is required',
      });
    }
  });

export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;
export type RegisterDoctorInput = z.infer<typeof registerDoctorSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type UpdatePatientProfileInput = z.infer<typeof updatePatientProfileSchema>;
export type UpdateDoctorProfileSetupInput = z.infer<typeof updateDoctorProfileSetupSchema>;
export type DoctorApprovalDecisionInput = z.infer<typeof doctorApprovalDecisionSchema>;
