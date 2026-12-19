import { Router } from 'express';
import {
  patientCancelAppointmentSchema,
  patientRescheduleAppointmentSchema,
  updatePatientProfileSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { patientsController } from './patients.controller';

export const patientsRouter = Router();

patientsRouter.use(authenticate, requireRole('PATIENT'));

patientsRouter.get(
  '/me/dashboard',
  asyncHandler((req, res) => patientsController.getDashboard(req, res)),
);

patientsRouter.get(
  '/me/profile',
  asyncHandler((req, res) => patientsController.getMyProfile(req, res)),
);

patientsRouter.patch(
  '/me/profile',
  validateBody(updatePatientProfileSchema),
  asyncHandler((req, res) => patientsController.updateMyProfile(req, res)),
);

patientsRouter.get(
  '/me/appointments',
  asyncHandler((req, res) => patientsController.listAppointments(req, res)),
);

patientsRouter.get(
  '/me/appointments/:appointmentId/reschedule-slots',
  asyncHandler((req, res) => patientsController.getRescheduleSlots(req, res)),
);

patientsRouter.get(
  '/me/appointments/:appointmentId/reschedule-sessions',
  asyncHandler((req, res) => patientsController.getRescheduleSessions(req, res)),
);

patientsRouter.get(
  '/me/appointments/:appointmentId/cancellation-preview',
  asyncHandler((req, res) => patientsController.getCancellationPreview(req, res)),
);

patientsRouter.get(
  '/me/appointments/:appointmentId/history',
  asyncHandler((req, res) => patientsController.getAppointmentHistory(req, res)),
);

patientsRouter.post(
  '/me/appointments/:appointmentId/cancel',
  validateBody(patientCancelAppointmentSchema),
  asyncHandler((req, res) => patientsController.cancelAppointment(req, res)),
);

patientsRouter.post(
  '/me/appointments/:appointmentId/reschedule',
  validateBody(patientRescheduleAppointmentSchema),
  asyncHandler((req, res) => patientsController.rescheduleAppointment(req, res)),
);

patientsRouter.get(
  '/me/payments',
  asyncHandler((req, res) => patientsController.listPayments(req, res)),
);

patientsRouter.get(
  '/me/payments/:paymentId/receipt',
  asyncHandler((req, res) => patientsController.getReceipt(req, res)),
);
