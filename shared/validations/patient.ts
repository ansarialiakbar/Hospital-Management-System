import { z } from 'zod';

export const patientAppointmentsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const patientCancelAppointmentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(500),
});

export const patientRescheduleAppointmentSchema = z.object({
  newSlotId: z.string().uuid('Select a valid appointment slot'),
  reason: z.string().trim().max(500).optional(),
});

export const patientPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const notificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type PatientAppointmentsQueryInput = z.infer<typeof patientAppointmentsQuerySchema>;
export type PatientCancelAppointmentInput = z.infer<typeof patientCancelAppointmentSchema>;
export type PatientRescheduleAppointmentInput = z.infer<typeof patientRescheduleAppointmentSchema>;
export type PatientPaymentsQueryInput = z.infer<typeof patientPaymentsQuerySchema>;
export type NotificationsQueryInput = z.infer<typeof notificationsQuerySchema>;
