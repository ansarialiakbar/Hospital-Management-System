import { Router } from 'express';
import { createReportedIssueSchema, type CreateReportedIssueInput } from '@hms/shared';
import { db } from '../../config/db';
import { authenticate } from '../../middlewares/auth';
import { issueRateLimiter } from '../../middlewares/rateLimit';
import { validateBody } from '../../middlewares/validate';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { asyncHandler, sendSuccess } from '../../utils/response';

export const issuesRouter = Router();

issuesRouter.use(authenticate);

issuesRouter.get(
  '/mine',
  asyncHandler(async (req, res) => {
    if (!req.authUser) throw new UnauthorizedError();
    const rows = await db('reported_issues')
      .where({ reported_by: req.authUser.id })
      .orderBy('created_at', 'desc')
      .limit(50);
    sendSuccess(res, rows);
  }),
);

issuesRouter.post(
  '/',
  issueRateLimiter,
  validateBody(createReportedIssueSchema),
  asyncHandler(async (req, res) => {
    if (!req.authUser) throw new UnauthorizedError();
    const body = req.body as CreateReportedIssueInput;

    if (body.appointmentId) {
      const apptQuery = db('appointments as a').where('a.id', body.appointmentId);
      if (req.authUser.role === 'PATIENT') {
        apptQuery
          .join('patients as pat', 'a.patient_id', 'pat.id')
          .andWhere('pat.user_id', req.authUser.id);
      } else if (req.authUser.role === 'DOCTOR') {
        apptQuery
          .join('doctors as doc', 'a.doctor_id', 'doc.id')
          .andWhere('doc.user_id', req.authUser.id);
      }
      const appt = await apptQuery.first<{ id: string }>('a.id');
      if (!appt) {
        throw new BadRequestError('Referenced appointment not found for your account', 'INVALID_APPOINTMENT');
      }
    }

    const [created] = await db('reported_issues')
      .insert({
        reported_by: req.authUser.id,
        appointment_id: body.appointmentId ?? null,
        category: body.category,
        subject: body.subject,
        description: body.description,
        status: 'OPEN',
      })
      .returning('*');

    sendSuccess(res, created, 201);
  }),
);
