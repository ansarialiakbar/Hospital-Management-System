import type { Request, Response } from 'express';
import { doctorSlotsDateQuerySchema, publicDoctorsQuerySchema } from '@hms/shared';
import { BadRequestError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { availabilityService } from '../availability/availability.service';
import { doctorsService } from './doctors.service';

export class PublicDoctorsController {
  async listSpecializations(req: Request, res: Response): Promise<void> {
    const hasDoctors = req.query.hasDoctors === 'true';
    const specializations = await doctorsService.listPublicSpecializations({ hasDoctors });
    sendSuccess(res, specializations);
  }

  async listLocations(_req: Request, res: Response): Promise<void> {
    const locations = await doctorsService.listPublicLocations();
    sendSuccess(res, locations);
  }

  async listDoctors(req: Request, res: Response): Promise<void> {
    const parsed = publicDoctorsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Invalid search parameters',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }

    const doctors = await doctorsService.listPublicDoctors(parsed.data);
    sendSuccess(res, doctors);
  }

  async getDoctorBySlug(req: Request, res: Response): Promise<void> {
    const slug = String(req.params.slug ?? '').trim();
    if (!slug) {
      throw new BadRequestError('Doctor slug is required', 'INVALID_SLUG');
    }
    const doctor = await doctorsService.getPublicDoctorBySlug(slug);
    sendSuccess(res, doctor);
  }

  async listAvailableSlots(req: Request, res: Response): Promise<void> {
    const idOrSlug = String(req.params.idOrSlug ?? '').trim();
    if (!idOrSlug) {
      throw new BadRequestError('Doctor identifier is required', 'INVALID_DOCTOR_ID');
    }
    const parsed = doctorSlotsDateQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Date query parameter (YYYY-MM-DD) is required',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }

    const slots = await availabilityService.listPublicSlotsForDoctor(idOrSlug, parsed.data.date);
    sendSuccess(res, slots);
  }

  async listAvailableSessions(req: Request, res: Response): Promise<void> {
    const idOrSlug = String(req.params.idOrSlug ?? '').trim();
    if (!idOrSlug) {
      throw new BadRequestError('Doctor identifier is required', 'INVALID_DOCTOR_ID');
    }
    const parsed = doctorSlotsDateQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Date query parameter (YYYY-MM-DD) is required',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }

    const sessions = await availabilityService.listPublicSessionsForDoctor(
      idOrSlug,
      parsed.data.date,
    );
    sendSuccess(res, sessions);
  }
}

export const publicDoctorsController = new PublicDoctorsController();
