import type { Request, Response } from 'express';
import { z } from 'zod';
import type { ReserveBookingInput } from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { appointmentsService } from './appointments.service';

const uuidSchema = z.string().uuid('Invalid appointment ID format');

export class AppointmentsController {
  async reserve(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const reservation = await appointmentsService.reserveAppointment(
      req.authUser.id,
      req.body as ReserveBookingInput,
    );
    sendSuccess(res, reservation, 201);
  }

  async getDetail(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const detail = await appointmentsService.getBookingDetail(req.authUser.id, parsedId.data);
    sendSuccess(res, detail);
  }

  async release(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const result = await appointmentsService.releaseReservation(req.authUser.id, parsedId.data);
    sendSuccess(res, result);
  }
}

export const appointmentsController = new AppointmentsController();
