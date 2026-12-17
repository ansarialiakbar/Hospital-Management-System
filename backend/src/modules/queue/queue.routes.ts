import { Router } from 'express';
import {
  updateDoctorQueueSettingsSchema,
  updateQueueAppointmentStatusSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { queueController } from './queue.controller';

export const queueRouter = Router();

queueRouter.use(authenticate);

// Doctor queue management routes
queueRouter.get(
  '/doctor/today',
  requireRole('DOCTOR'),
  asyncHandler((req, res) => queueController.getDoctorTodayQueue(req, res)),
);

queueRouter.post(
  '/doctor/appointments/:appointmentId/status',
  requireRole('DOCTOR'),
  validateBody(updateQueueAppointmentStatusSchema),
  asyncHandler((req, res) => queueController.transitionStatus(req, res)),
);

queueRouter.post(
  '/doctor/next',
  requireRole('DOCTOR'),
  asyncHandler((req, res) => queueController.moveToNextPatient(req, res)),
);

queueRouter.patch(
  '/doctor/settings',
  requireRole('DOCTOR'),
  validateBody(updateDoctorQueueSettingsSchema),
  asyncHandler((req, res) => queueController.updateSettings(req, res)),
);

// Patient live queue tracking routes
queueRouter.get(
  '/patient/today',
  requireRole('PATIENT'),
  asyncHandler((req, res) => queueController.listPatientActiveQueues(req, res)),
);

queueRouter.get(
  '/patient/appointments/:appointmentId',
  requireRole('PATIENT'),
  asyncHandler((req, res) => queueController.getPatientAppointmentQueue(req, res)),
);
