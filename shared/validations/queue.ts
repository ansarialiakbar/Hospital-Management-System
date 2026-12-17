import { z } from 'zod';
import { QUEUE_TRANSITION_STATUSES } from '../types/queue';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const updateQueueAppointmentStatusSchema = z.object({
  status: z.enum(QUEUE_TRANSITION_STATUSES),
  note: z.string().trim().max(300).optional(),
});

export const updateDoctorQueueSettingsSchema = z.object({
  queueDate: z.string().regex(isoDateRegex, 'Date must be YYYY-MM-DD').optional(),
  isPaused: z.boolean().optional(),
  pauseReason: z.string().trim().max(300).nullable().optional(),
  estimatedConsultationMins: z.number().int().min(5).max(120).optional(),
  delayMins: z.number().int().min(0).max(240).optional(),
  notifyDelayPatients: z.boolean().optional(),
});

export const doctorQueueQuerySchema = z.object({
  date: z.string().regex(isoDateRegex, 'Date must be YYYY-MM-DD').optional(),
});

export type UpdateQueueAppointmentStatusInput = z.infer<typeof updateQueueAppointmentStatusSchema>;
export type UpdateDoctorQueueSettingsInput = z.infer<typeof updateDoctorQueueSettingsSchema>;
