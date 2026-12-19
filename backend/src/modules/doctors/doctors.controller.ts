import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  doctorAppointmentsQuerySchema,
  type CreateDoctorServiceInput,
  type DoctorCancelAppointmentInput,
  type DoctorQualificationInput,
  type DoctorRescheduleAppointmentInput,
  type DoctorSpecializationsSyncInput,
  type UpdateDoctorProfileSetupInput,
  type UpdateDoctorServiceInput,
} from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { doctorsService } from './doctors.service';

const uuidSchema = z.string().uuid('Invalid identifier format');

export class DoctorsController {
  async getDashboard(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const overview = await doctorsService.getDashboardOverview(req.authUser.id);
    sendSuccess(res, overview);
  }

  async getMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const profile = await doctorsService.getFullProfile(req.authUser.id);
    sendSuccess(res, profile);
  }

  async updateMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const updated = await doctorsService.updateCoreProfile(
      req.authUser.id,
      req.body as UpdateDoctorProfileSetupInput,
    );
    sendSuccess(res, updated);
  }

  async getCatalog(_req: Request, res: Response): Promise<void> {
    const catalog = await doctorsService.getCatalog();
    sendSuccess(res, catalog);
  }

  async syncSpecializations(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const updated = await doctorsService.syncSpecializations(
      req.authUser.id,
      req.body as DoctorSpecializationsSyncInput,
    );
    sendSuccess(res, updated);
  }

  async addQualification(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const created = await doctorsService.addQualification(
      req.authUser.id,
      req.body as DoctorQualificationInput,
    );
    sendSuccess(res, created, 201);
  }

  async deleteQualification(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.qualificationId);
    if (!parsedId.success) throw new BadRequestError('Invalid qualification ID', 'INVALID_ID');

    await doctorsService.deleteQualification(req.authUser.id, parsedId.data);
    sendSuccess(res, { deleted: true });
  }

  async createService(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const created = await doctorsService.createService(
      req.authUser.id,
      req.body as CreateDoctorServiceInput,
    );
    sendSuccess(res, created, 201);
  }

  async updateService(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.serviceId);
    if (!parsedId.success) throw new BadRequestError('Invalid service ID', 'INVALID_ID');

    const updated = await doctorsService.updateService(
      req.authUser.id,
      parsedId.data,
      req.body as UpdateDoctorServiceInput,
    );
    sendSuccess(res, updated);
  }

  async deleteService(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.serviceId);
    if (!parsedId.success) throw new BadRequestError('Invalid service ID', 'INVALID_ID');

    await doctorsService.deleteService(req.authUser.id, parsedId.data);
    sendSuccess(res, { deleted: true });
  }

  async listAppointments(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = doctorAppointmentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Invalid query parameters',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }
    const list = await doctorsService.listAppointments(req.authUser.id, parsed.data);
    sendSuccess(res, list);
  }

  async getAppointmentHistory(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const detail = await doctorsService.getAppointmentAudit(req.authUser.id, parsedId.data);
    sendSuccess(res, detail);
  }

  async getRescheduleSessions(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const sessions = await doctorsService.getRescheduleSessions(req.authUser.id, parsedId.data);
    sendSuccess(res, sessions);
  }

  async cancelAppointment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const result = await doctorsService.cancelAppointment(
      req.authUser.id,
      parsedId.data,
      req.body as DoctorCancelAppointmentInput,
    );
    sendSuccess(res, result);
  }

  async rescheduleAppointment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const updated = await doctorsService.rescheduleAppointment(
      req.authUser.id,
      parsedId.data,
      req.body as DoctorRescheduleAppointmentInput,
    );
    sendSuccess(res, updated);
  }
}

export const doctorsController = new DoctorsController();
