import { Router } from 'express';
import {
  createDoctorServiceSchema,
  doctorCancelAppointmentSchema,
  doctorQualificationInputSchema,
  doctorRescheduleAppointmentSchema,
  doctorSpecializationsSyncSchema,
  updateDoctorProfileSetupSchema,
  updateDoctorServiceSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { doctorsController } from './doctors.controller';

export const doctorRouter = Router();

// Strictly scoped to authenticated DOCTOR user's own profile & appointments
doctorRouter.use(authenticate, requireRole('DOCTOR'));

doctorRouter.get(
  '/dashboard',
  asyncHandler((req, res) => doctorsController.getDashboard(req, res)),
);

doctorRouter.get(
  '/catalog',
  asyncHandler((req, res) => doctorsController.getCatalog(req, res)),
);

doctorRouter.get(
  '/profile',
  asyncHandler((req, res) => doctorsController.getMyProfile(req, res)),
);

doctorRouter.put(
  '/profile',
  validateBody(updateDoctorProfileSetupSchema),
  asyncHandler((req, res) => doctorsController.updateMyProfile(req, res)),
);

doctorRouter.put(
  '/specializations',
  validateBody(doctorSpecializationsSyncSchema),
  asyncHandler((req, res) => doctorsController.syncSpecializations(req, res)),
);

doctorRouter.post(
  '/qualifications',
  validateBody(doctorQualificationInputSchema),
  asyncHandler((req, res) => doctorsController.addQualification(req, res)),
);

doctorRouter.delete(
  '/qualifications/:qualificationId',
  asyncHandler((req, res) => doctorsController.deleteQualification(req, res)),
);

doctorRouter.post(
  '/services',
  validateBody(createDoctorServiceSchema),
  asyncHandler((req, res) => doctorsController.createService(req, res)),
);

doctorRouter.patch(
  '/services/:serviceId',
  validateBody(updateDoctorServiceSchema),
  asyncHandler((req, res) => doctorsController.updateService(req, res)),
);

doctorRouter.delete(
  '/services/:serviceId',
  asyncHandler((req, res) => doctorsController.deleteService(req, res)),
);

doctorRouter.get(
  '/appointments',
  asyncHandler((req, res) => doctorsController.listAppointments(req, res)),
);

doctorRouter.get(
  '/appointments/:appointmentId/history',
  asyncHandler((req, res) => doctorsController.getAppointmentHistory(req, res)),
);

doctorRouter.get(
  '/appointments/:appointmentId/reschedule-sessions',
  asyncHandler((req, res) => doctorsController.getRescheduleSessions(req, res)),
);

doctorRouter.post(
  '/appointments/:appointmentId/cancel',
  validateBody(doctorCancelAppointmentSchema),
  asyncHandler((req, res) => doctorsController.cancelAppointment(req, res)),
);

doctorRouter.post(
  '/appointments/:appointmentId/reschedule',
  validateBody(doctorRescheduleAppointmentSchema),
  asyncHandler((req, res) => doctorsController.rescheduleAppointment(req, res)),
);
