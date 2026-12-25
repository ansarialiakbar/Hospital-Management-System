import { Router } from 'express';
import {
  createTestimonialSchema,
  testimonialUploadSignatureSchema,
  updateTestimonialSchema,
  verifyTestimonialUploadSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { testimonialsController } from './testimonials.controller';

export const publicTestimonialsRouter = Router();

publicTestimonialsRouter.get(
  '/',
  asyncHandler((req, res) => testimonialsController.listPublic(req, res)),
);

publicTestimonialsRouter.get(
  '/featured',
  asyncHandler((req, res) => testimonialsController.listFeaturedPublic(req, res)),
);

export const adminTestimonialsRouter = Router();

adminTestimonialsRouter.use(authenticate, requireRole('ADMIN'));

adminTestimonialsRouter.get(
  '/',
  asyncHandler((req, res) => testimonialsController.listAdmin(req, res)),
);

adminTestimonialsRouter.post(
  '/upload-signature',
  validateBody(testimonialUploadSignatureSchema),
  asyncHandler((req, res) => testimonialsController.requestUploadSignature(req, res)),
);

adminTestimonialsRouter.post(
  '/verify-upload',
  validateBody(verifyTestimonialUploadSchema),
  asyncHandler((req, res) => testimonialsController.verifyUploadedVideo(req, res)),
);

adminTestimonialsRouter.post(
  '/cleanup-orphans',
  asyncHandler((req, res) => testimonialsController.cleanupOrphans(req, res)),
);

adminTestimonialsRouter.post(
  '/',
  validateBody(createTestimonialSchema),
  asyncHandler((req, res) => testimonialsController.create(req, res)),
);

adminTestimonialsRouter.patch(
  '/:testimonialId',
  validateBody(updateTestimonialSchema),
  asyncHandler((req, res) => testimonialsController.update(req, res)),
);

adminTestimonialsRouter.delete(
  '/:testimonialId',
  asyncHandler((req, res) => testimonialsController.remove(req, res)),
);
