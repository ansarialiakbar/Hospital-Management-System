import { Router } from 'express';
import { doctorApprovalDecisionSchema } from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { adminController } from './admin.controller';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get(
  '/doctors',
  asyncHandler((req, res) => adminController.listDoctors(req, res)),
);

adminRouter.patch(
  '/doctors/:doctorId/approval',
  validateBody(doctorApprovalDecisionSchema),
  asyncHandler((req, res) => adminController.decideDoctorApproval(req, res)),
);

adminRouter.get(
  '/audit-logs',
  asyncHandler((req, res) => adminController.listAuditLogs(req, res)),
);
