import { Router } from 'express';
import { asyncHandler } from '../../utils/response';
import { publicDoctorsController } from './public-doctors.controller';

export const publicDoctorsRouter = Router();

publicDoctorsRouter.get(
  '/specializations',
  asyncHandler((req, res) => publicDoctorsController.listSpecializations(req, res)),
);

publicDoctorsRouter.get(
  '/locations',
  asyncHandler((req, res) => publicDoctorsController.listLocations(req, res)),
);

publicDoctorsRouter.get(
  '/',
  asyncHandler((req, res) => publicDoctorsController.listDoctors(req, res)),
);

publicDoctorsRouter.get(
  '/:idOrSlug/sessions',
  asyncHandler((req, res) => publicDoctorsController.listAvailableSessions(req, res)),
);

publicDoctorsRouter.get(
  '/:idOrSlug/slots',
  asyncHandler((req, res) => publicDoctorsController.listAvailableSlots(req, res)),
);

publicDoctorsRouter.get(
  '/:slug',
  asyncHandler((req, res) => publicDoctorsController.getDoctorBySlug(req, res)),
);
