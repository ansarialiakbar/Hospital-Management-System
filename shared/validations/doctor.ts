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

export const publicDoctorsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  specialization: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type DoctorQualificationInput = z.infer<typeof doctorQualificationInputSchema>;
export type DoctorSpecializationsSyncInput = z.infer<typeof doctorSpecializationsSyncSchema>;
export type CreateDoctorServiceInput = z.infer<typeof createDoctorServiceSchema>;
export type UpdateDoctorServiceInput = z.infer<typeof updateDoctorServiceSchema>;
export type DoctorAppointmentsQueryInput = z.infer<typeof doctorAppointmentsQuerySchema>;
export type PublicDoctorsQueryInput = z.infer<typeof publicDoctorsQuerySchema>;
