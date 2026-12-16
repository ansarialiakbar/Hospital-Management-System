import type { Request, Response } from 'express';
import { z } from 'zod';
import { notificationsQuerySchema } from '@hms/shared';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { notificationsRepository } from './notifications.repository';

const uuidSchema = z.string().uuid('Invalid notification ID');

export class NotificationsController {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = notificationsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors);
    }

    const result = await notificationsRepository.listByUser(req.authUser.id, parsed.data);
    sendSuccess(res, result);
  }

  async markRead(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.notificationId);
    if (!parsedId.success) {
      throw new BadRequestError('Invalid notification ID', 'INVALID_ID');
    }

    const updated = await notificationsRepository.markAsRead(req.authUser.id, parsedId.data);
    if (!updated) {
      throw new NotFoundError('Notification not found');
    }
    sendSuccess(res, updated);
  }

  async markAllRead(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const updatedCount = await notificationsRepository.markAllAsRead(req.authUser.id);
    sendSuccess(res, { updatedCount });
  }

  async listAppointmentDeliveryLogs(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) {
      throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');
    }

    const logs = await notificationsRepository.listDeliveryLogsByAppointment(
      parsedId.data,
      req.authUser.id,
      req.authUser.role,
    );
    if (!logs) {
      throw new NotFoundError('Appointment notifications not found');
    }
    sendSuccess(res, logs);
  }
}

export const notificationsController = new NotificationsController();
