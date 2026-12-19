import { z } from 'zod';

export const doctorQualificationInputSchema = z.object({
  degree: z.string().trim().min(2, 'Degree is required').max(120),
  institution: z.string().trim().min(2, 'Institution is required').max(200),
  yearCompleted: z.coerce
    .number()
    .int()
    .min(1950, 'Enter a valid year')
    .max(2100, 'Enter a valid year')
    .nullable()
    .optional(),
});

export const doctorSpecializationsSyncSchema = z.object({
  primarySpecializationId: z.string().uuid('Select a valid primary specialization'),
  secondarySpecializationIds: z
    .array(z.string().uuid('Invalid specialization ID'))
    .max(10)
    .default([]),
});

export const createDoctorServiceSchema = z.object({
  catalogServiceId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2, 'Service name is required').max(150),
  description: z.string().trim().max(1000).nullable().optional(),
  durationMins: z.coerce.number().int().min(5).max(180).nullable().optional(),
  feePaise: z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updateDoctorServiceSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  durationMins: z.coerce.number().int().min(5).max(180).nullable().optional(),
  feePaise: z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const doctorAppointmentsQuerySchema = z.object({
  scope: z.enum(['today', 'upcoming', 'history', 'all']).default('today'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const doctorCancelAppointmentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(500),
});

const doctorIsoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const doctorRescheduleAppointmentSchema = z
  .object({
    newSlotId: z.string().uuid('Select a valid appointment slot').optional(),
    newAvailabilityId: z.string().uuid('Select a valid clinic session').optional(),
    newDate: z.string().regex(doctorIsoDateRegex, 'Date must be YYYY-MM-DD').optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => Boolean(data.newSlotId || (data.newAvailabilityId && data.newDate)),
    {
      message: 'Select a valid clinic session or slot to reschedule',
      path: ['newAvailabilityId'],
    },
  );

export const AVAILABILITY_FILTER_OPTIONS = [
  'any',
  'today',
  'next_3_days',
  'next_7_days',
] as const;

export const DOCTOR_SORT_OPTIONS = [
  'experience_desc',
  'fee_asc',
  'fee_desc',
  'next_available',
] as const;

export const publicDoctorsQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    specialization: z.string().trim().max(120).optional(),
    city: z.string().trim().max(100).optional(),
    location: z.string().trim().max(120).optional(),
    minFeePaise: z.coerce.number().int().min(0).max(10_000_000).optional(),
    maxFeePaise: z.coerce.number().int().min(0).max(10_000_000).optional(),
    availability: z.enum(AVAILABILITY_FILTER_OPTIONS).optional(),
    availableDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
      .optional(),
    sort: z.enum(DOCTOR_SORT_OPTIONS).default('experience_desc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .superRefine((data, ctx) => {
    if (
      data.minFeePaise !== undefined &&
      data.maxFeePaise !== undefined &&
      data.maxFeePaise < data.minFeePaise
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxFeePaise'],
        message: 'Maximum fee must be greater than or equal to minimum fee',
      });
    }
  });

export type DoctorQualificationInput = z.infer<typeof doctorQualificationInputSchema>;
export type DoctorSpecializationsSyncInput = z.infer<typeof doctorSpecializationsSyncSchema>;
export type CreateDoctorServiceInput = z.infer<typeof createDoctorServiceSchema>;
export type UpdateDoctorServiceInput = z.infer<typeof updateDoctorServiceSchema>;
export type DoctorAppointmentsQueryInput = z.infer<typeof doctorAppointmentsQuerySchema>;
export type DoctorCancelAppointmentInput = z.infer<typeof doctorCancelAppointmentSchema>;
export type DoctorRescheduleAppointmentInput = z.infer<typeof doctorRescheduleAppointmentSchema>;
export type PublicDoctorsQueryInput = z.infer<typeof publicDoctorsQuerySchema>;
