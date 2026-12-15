import type { Request, Response } from 'express';
import type { UpdateDoctorProfileSetupInput } from '@hms/shared';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { doctorsRepository, mapDoctorToDto } from './doctors.repository';

export class DoctorsController {
  async getMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const doctor = await doctorsRepository.findByUserId(req.authUser.id);
    if (!doctor) {
      throw new NotFoundError('Doctor profile not found');
    }
    sendSuccess(res, mapDoctorToDto(doctor));
  }

  async updateMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const updated = await doctorsRepository.updateByUserId(
      req.authUser.id,
      req.body as UpdateDoctorProfileSetupInput,
    );
    sendSuccess(res, mapDoctorToDto(updated));
  }
}

export const doctorsController = new DoctorsController();
