import { z } from 'zod';
import {
  ALLOWED_TESTIMONIAL_VIDEO_MIME_TYPES,
  TESTIMONIAL_STATUSES,
  TESTIMONIAL_TYPES,
} from '../types/testimonials';

const DATA_IMAGE_URL_REGEX = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_AVATAR_DATA_URL_LENGTH = 650_000;

const optionalAvatarUrlSchema = z
  .string()
  .trim()
  .max(MAX_AVATAR_DATA_URL_LENGTH, 'Avatar image must be under 475 KB')
  .refine((val) => {
    if (val === '') return true;
    if (/^https?:\/\//i.test(val)) return val.length <= 1000;
    return DATA_IMAGE_URL_REGEX.test(val);
  }, 'Avatar must be a valid PNG/JPG/WebP image or http(s) URL')
  .nullable()
  .optional()
  .transform((val) => (val === '' ? null : val));

const optionalNullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((val) => (val === '' ? null : val));

export const testimonialUploadSignatureSchema = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(255),
  contentType: z.enum(ALLOWED_TESTIMONIAL_VIDEO_MIME_TYPES, {
    errorMap: () => ({ message: 'Only MP4, MOV, or WebM video files are supported' }),
  }),
  fileSizeBytes: z.coerce
    .number()
    .int()
    .positive('Video file cannot be empty'),
});

export const verifyTestimonialUploadSchema = z.object({
  intentId: z.string().uuid('Invalid upload intent ID'),
  publicId: z.string().trim().min(3, 'Missing video public ID').max(300),
  version: z.union([z.string().trim().min(1), z.number().int().positive()]).transform(String),
  signature: z.string().trim().min(16, 'Invalid Cloudinary upload signature').max(128),
});

export const createTestimonialSchema = z
  .object({
    type: z.enum(TESTIMONIAL_TYPES),
    patientDisplayName: z
      .string()
      .trim()
      .min(2, 'Patient display name must be at least 2 characters')
      .max(120),
    title: z
      .string()
      .trim()
      .min(3, 'Testimonial title must be at least 3 characters')
      .max(200),
    content: optionalNullableText(2000),
    doctorName: optionalNullableText(180),
    patientAvatarUrl: optionalAvatarUrlSchema,
    uploadIntentId: z.string().uuid('Invalid upload intent ID').nullable().optional(),
    videoThumbnailUrl: optionalNullableText(1000),
    status: z.enum(TESTIMONIAL_STATUSES).default('DRAFT'),
    isFeatured: z.boolean().default(false),
    displayOrder: z.coerce.number().int().min(0).max(9999).default(0),
    consentConfirmed: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'TEXT') {
      if (!data.content || data.content.trim().length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['content'],
          message: 'Text testimonial content must be at least 10 characters',
        });
      }
    }

    if (data.type === 'VIDEO' && !data.uploadIntentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['uploadIntentId'],
        message: 'Please upload and verify a video before saving a video testimonial',
      });
    }

    if (data.status === 'PUBLISHED' && !data.consentConfirmed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['consentConfirmed'],
        message: 'Explicit patient consent must be confirmed before publishing',
      });
    }

    if (data.videoThumbnailUrl && !/^https?:\/\//i.test(data.videoThumbnailUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['videoThumbnailUrl'],
        message: 'Video thumbnail URL must start with http:// or https://',
      });
    }
  });

export const updateTestimonialSchema = z
  .object({
    patientDisplayName: z.string().trim().min(2).max(120).optional(),
    title: z.string().trim().min(3).max(200).optional(),
    content: optionalNullableText(2000),
    doctorName: optionalNullableText(180),
    patientAvatarUrl: optionalAvatarUrlSchema,
    uploadIntentId: z.string().uuid('Invalid upload intent ID').nullable().optional(),
    videoThumbnailUrl: optionalNullableText(1000),
    status: z.enum(TESTIMONIAL_STATUSES).optional(),
    isFeatured: z.boolean().optional(),
    displayOrder: z.coerce.number().int().min(0).max(9999).optional(),
    consentConfirmed: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.videoThumbnailUrl && !/^https?:\/\//i.test(data.videoThumbnailUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['videoThumbnailUrl'],
        message: 'Video thumbnail URL must start with http:// or https://',
      });
    }
  });

export const adminTestimonialsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  type: z.enum(TESTIMONIAL_TYPES).optional(),
  status: z.enum(TESTIMONIAL_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type TestimonialUploadSignatureInput = z.infer<typeof testimonialUploadSignatureSchema>;
export type VerifyTestimonialUploadInput = z.infer<typeof verifyTestimonialUploadSchema>;
export type CreateTestimonialInput = z.infer<typeof createTestimonialSchema>;
export type UpdateTestimonialInput = z.infer<typeof updateTestimonialSchema>;
export type AdminTestimonialsQueryInput = z.infer<typeof adminTestimonialsQuerySchema>;
