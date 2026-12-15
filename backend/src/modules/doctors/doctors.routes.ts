import { Router } from 'express';
import { updateDoctorProfileSetupSchema } from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { doctorsController } from './doctors.controller';

export const doctorRouter = Router();

// Strictly scoped to authenticated DOCTOR user's own profile
doctorRouter.use(authenticate, requireRole('DOCTOR'));

doctorRouter.get(
  '/profile',
  asyncHandler((req, res) => doctorsController.getMyProfile(req, res)),
);

doctorRouter.put(
  '/profile',
  validateBody(updateDoctorProfileSetupSchema),
  asyncHandler((req, res) => doctorsController.updateMyProfile(req, res)),
);
