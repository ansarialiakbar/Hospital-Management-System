import type { Request, Response } from 'express';
import { publicDoctorsQuerySchema } from '@hms/shared';
import { BadRequestError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { doctorsService } from './doctors.service';

export class PublicDoctorsController {
  async listSpecializations(_req: Request, res: Response): Promise<void> {
    const catalog = await doctorsService.getCatalog();
    sendSuccess(res, catalog.specializations);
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
}

export const publicDoctorsController = new PublicDoctorsController();
