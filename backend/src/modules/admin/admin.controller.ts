import type { Request, Response } from 'express';
import { z } from 'zod';
import { DOCTOR_APPROVAL_STATUSES, type DoctorApprovalDecisionInput } from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { adminService } from './admin.service';

const uuidSchema = z.string().uuid('Invalid doctor ID format');
const statusQuerySchema = z.enum(DOCTOR_APPROVAL_STATUSES).optional();

export class AdminController {
  async listDoctors(req: Request, res: Response): Promise<void> {
    const parsedStatus = statusQuerySchema.safeParse(req.query.status);
    if (!parsedStatus.success) {
      throw new BadRequestError('Invalid status filter', 'VALIDATION_ERROR');
    }
    const doctors = await adminService.listDoctors(parsedStatus.data);
    sendSuccess(res, doctors);
  }

  async decideDoctorApproval(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.doctorId);
    if (!parsedId.success) {
      throw new BadRequestError('Invalid doctor ID format', 'INVALID_ID');
    }

    const updated = await adminService.decideDoctorApproval(
      parsedId.data,
      req.authUser.id,
      req.body as DoctorApprovalDecisionInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async listAuditLogs(_req: Request, res: Response): Promise<void> {
    const logs = await adminService.listAuditLogs();
    sendSuccess(res, logs);
  }
}

export const adminController = new AdminController();
