import type { Request, Response } from 'express';
import { z } from 'zod';
import { doctorQueueQuerySchema } from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { queueService } from './queue.service';

const uuidSchema = z.string().uuid('Invalid appointment ID format');

export class QueueController {
  async getDoctorTodayQueue(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = doctorQueueQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Invalid queue date query',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }

    const snapshot = await queueService.getDoctorTodayQueue(req.authUser.id, parsed.data.date);
    sendSuccess(res, snapshot);
  }

  async transitionStatus(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) {
      throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');
    }

    const snapshot = await queueService.transitionAppointmentStatus(
      req.authUser.id,
      parsedId.data,
      req.body,
    );
    sendSuccess(res, snapshot);
  }

  async moveToNextPatient(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const dateParam = typeof req.body?.queueDate === 'string' ? req.body.queueDate : undefined;
    const outcome = await queueService.moveToNextPatient(req.authUser.id, dateParam);
    sendSuccess(res, outcome);
  }

  async updateSettings(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const snapshot = await queueService.updateDoctorQueueSettings(req.authUser.id, req.body);
    sendSuccess(res, snapshot);
  }

  async getPatientAppointmentQueue(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) {
      throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');
    }

    const queueStatus = await queueService.getPatientAppointmentQueueStatus(
      req.authUser.id,
      parsedId.data,
    );
    sendSuccess(res, queueStatus);
  }

  async listPatientActiveQueues(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const items = await queueService.listPatientActiveQueues(req.authUser.id);
    sendSuccess(res, items);
  }
}

export const queueController = new QueueController();
