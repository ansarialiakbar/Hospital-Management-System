import { Router } from 'express';
import { authenticate } from '../../middlewares/auth';
import { asyncHandler } from '../../utils/response';
import { notificationsController } from './notifications.controller';

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);

notificationsRouter.get(
  '/',
  asyncHandler((req, res) => notificationsController.list(req, res)),
);

notificationsRouter.get(
  '/appointments/:appointmentId/delivery',
  asyncHandler((req, res) => notificationsController.listAppointmentDeliveryLogs(req, res)),
);

notificationsRouter.patch(
  '/read-all',
  asyncHandler((req, res) => notificationsController.markAllRead(req, res)),
);

notificationsRouter.patch(
  '/:notificationId/read',
  asyncHandler((req, res) => notificationsController.markRead(req, res)),
);
