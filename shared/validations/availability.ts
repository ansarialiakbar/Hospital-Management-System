import { z } from 'zod';

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const baseScheduleFields = {
  startTime: z.string().regex(timeRegex, 'Use HH:MM format (e.g., 09:00)').nullable().optional(),
  endTime: z.string().regex(timeRegex, 'Use HH:MM format (e.g., 17:00)').nullable().optional(),
  breakStartTime: z
    .string()
    .regex(timeRegex, 'Use HH:MM format')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  breakEndTime: z
    .string()
    .regex(timeRegex, 'Use HH:MM format')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  slotDurationMins: z.coerce.number().int().min(5).max(180).nullable().optional(),
  maxAppointments: z.coerce.number().int().min(1).max(200).nullable().optional(),
  effectiveFrom: z
    .string()
    .regex(dateRegex, 'Use YYYY-MM-DD')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  effectiveUntil: z
    .string()
    .regex(dateRegex, 'Use YYYY-MM-DD')
    .nullable()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  reason: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().default(true),
};

function toMinutes(t: string): number {
  const parts = t.split(':');
  return Number(parts[0] ?? 0) * 60 + Number(parts[1] ?? 0);
}

export const createAvailabilityRuleSchema = z
  .object({
    scheduleType: z.enum(['WEEKLY_RECURRING', 'EXTRA_HOURS', 'BLOCKED_DATE', 'HOLIDAY']),
    dayOfWeek: z.coerce.number().int().min(0).max(6).nullable().optional(),
    specificDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD format').nullable().optional(),
    ...baseScheduleFields,
  })
  .superRefine((data, ctx) => {
    if (data.scheduleType === 'WEEKLY_RECURRING') {
      if (data.dayOfWeek === null || data.dayOfWeek === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dayOfWeek'],
          message: 'Day of week is required for weekly schedules',
        });
      }
      if (data.specificDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['specificDate'],
          message: 'Weekly schedules cannot have a specific date',
        });
      }
    } else if (!data.specificDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['specificDate'],
        message: 'Date is required for extra hours, blocked dates, and holidays',
      });
    }

    if (data.scheduleType === 'WEEKLY_RECURRING' || data.scheduleType === 'EXTRA_HOURS') {
      if (!data.startTime || !data.endTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['startTime'],
          message: 'Start time and end time are required',
        });
        return;
      }
      const startMins = toMinutes(data.startTime);
      const endMins = toMinutes(data.endTime);
      if (endMins <= startMins) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endTime'],
          message: 'End time must be after start time',
        });
      }

      if (Boolean(data.breakStartTime) !== Boolean(data.breakEndTime)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['breakStartTime'],
          message: 'Provide both break start and break end times',
        });
      } else if (data.breakStartTime && data.breakEndTime) {
        const bStart = toMinutes(data.breakStartTime);
        const bEnd = toMinutes(data.breakEndTime);
        if (bEnd <= bStart) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['breakEndTime'],
            message: 'Break end time must be after break start time',
          });
        }
        if (bStart < startMins || bEnd > endMins) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['breakStartTime'],
            message: 'Break must fall inside working hours',
          });
        }
      }
    }

    if (data.effectiveFrom && data.effectiveUntil && data.effectiveUntil < data.effectiveFrom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['effectiveUntil'],
        message: 'Effective until date must be on or after effective from date',
      });
    }
  });

export const updateAvailabilityRuleSchema = z
  .object({
    ...baseScheduleFields,
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.startTime && data.endTime && toMinutes(data.endTime) <= toMinutes(data.startTime)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTime'],
        message: 'End time must be after start time',
      });
    }
    if (Boolean(data.breakStartTime) !== Boolean(data.breakEndTime)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['breakStartTime'],
        message: 'Provide both break start and break end times',
      });
    } else if (data.breakStartTime && data.breakEndTime) {
      if (toMinutes(data.breakEndTime) <= toMinutes(data.breakStartTime)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['breakEndTime'],
          message: 'Break end time must be after break start time',
        });
      }
      if (
        data.startTime &&
        data.endTime &&
        (toMinutes(data.breakStartTime) < toMinutes(data.startTime) ||
          toMinutes(data.breakEndTime) > toMinutes(data.endTime))
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['breakStartTime'],
          message: 'Break must fall inside working hours',
        });
      }
    }
  });

export const generateSlotsSchema = z
  .object({
    fromDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
    toDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
  })
  .superRefine((data, ctx) => {
    if (data.toDate < data.fromDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'End date must be on or after start date',
      });
    }
  });

export const calendarMonthQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM format'),
});

export const doctorSlotsDateQuerySchema = z.object({
  date: z.string().regex(dateRegex, 'Use YYYY-MM-DD format'),
});

export const updateSlotStatusSchema = z.object({
  status: z.enum(['AVAILABLE', 'BLOCKED']),
});

export type CreateAvailabilityRuleInput = z.infer<typeof createAvailabilityRuleSchema>;
export type UpdateAvailabilityRuleInput = z.infer<typeof updateAvailabilityRuleSchema>;
export type GenerateSlotsInput = z.infer<typeof generateSlotsSchema>;
export type CalendarMonthQueryInput = z.infer<typeof calendarMonthQuerySchema>;
export type DoctorSlotsDateQueryInput = z.infer<typeof doctorSlotsDateQuerySchema>;
export type UpdateSlotStatusInput = z.infer<typeof updateSlotStatusSchema>;
