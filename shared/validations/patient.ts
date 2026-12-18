import { z } from 'zod';

export const patientAppointmentsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const patientCancelAppointmentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(500),
});

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const patientRescheduleAppointmentSchema = z
  .object({
    newSlotId: z.string().uuid('Select a valid appointment slot').optional(),
    newAvailabilityId: z.string().uuid('Select a valid clinic session').optional(),
    newDate: z.string().regex(isoDateRegex, 'Date must be YYYY-MM-DD').optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => Boolean(data.newSlotId || (data.newAvailabilityId && data.newDate)),
    {
      message: 'Select a valid clinic session or slot to reschedule',
      path: ['newAvailabilityId'],
    },
  );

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
