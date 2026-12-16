import { z } from 'zod';

export const reserveBookingSchema = z.object({
  slotId: z.string().uuid('Please select a valid appointment slot'),
  serviceId: z
    .string()
    .uuid('Invalid service selection')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  reasonForVisit: z
    .string()
    .trim()
    .max(500, 'Reason for visit must be 500 characters or fewer')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
});

export type ReserveBookingInput = z.infer<typeof reserveBookingSchema>;
