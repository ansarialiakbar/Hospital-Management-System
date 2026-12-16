import { Router } from 'express';
import { reserveBookingSchema } from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { bookingRateLimiter } from '../../middlewares/rateLimit';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { appointmentsController } from './appointments.controller';

export const appointmentsRouter = Router();

appointmentsRouter.use(authenticate, requireRole('PATIENT'));

appointmentsRouter.post(
  '/reserve',
  bookingRateLimiter,
  validateBody(reserveBookingSchema),
  asyncHandler((req, res) => appointmentsController.reserve(req, res)),
);

appointmentsRouter.get(
  '/:appointmentId',
  asyncHandler((req, res) => appointmentsController.getDetail(req, res)),
);

appointmentsRouter.post(
  '/:appointmentId/release',
  asyncHandler((req, res) => appointmentsController.release(req, res)),
);
