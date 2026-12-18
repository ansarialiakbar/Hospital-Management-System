import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const reserveBookingSchema = z
  .object({
    slotId: z.string().uuid('Please select a valid appointment slot').optional(),
    doctorId: z.string().uuid('Invalid doctor selection').optional(),
    availabilityId: z.string().uuid('Please select a clinic session').optional(),
    appointmentDate: z
      .string()
      .regex(isoDateRegex, 'Appointment date must be YYYY-MM-DD')
      .optional(),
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
  })
  .refine(
    (data) =>
      Boolean(data.slotId || (data.doctorId && data.availabilityId && data.appointmentDate)),
    {
      message: 'Please select a date and clinic session to book.',
      path: ['availabilityId'],
    },
  );

export type ReserveBookingInput = z.infer<typeof reserveBookingSchema>;
