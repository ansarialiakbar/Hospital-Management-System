import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  patientAppointmentsQuerySchema,
  patientPaymentsQuerySchema,
  type PatientCancelAppointmentInput,
  type PatientRescheduleAppointmentInput,
  type UpdatePatientProfileInput,
} from '@hms/shared';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { renderReceiptHtml } from '../../utils/receipt';
import { sendSuccess } from '../../utils/response';
import { mapPatientToDto, patientsRepository } from './patients.repository';
import { patientsService } from './patients.service';

const uuidSchema = z.string().uuid('Invalid identifier format');

export class PatientsController {
  async getDashboard(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const overview = await patientsService.getDashboardOverview(req.authUser.id);
    sendSuccess(res, overview);
  }

  async getMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const patient = await patientsRepository.findByUserId(req.authUser.id);
    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }
    sendSuccess(res, mapPatientToDto(patient));
  }

  async updateMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const updated = await patientsRepository.updateByUserId(
      req.authUser.id,
      req.body as UpdatePatientProfileInput,
    );
    sendSuccess(res, mapPatientToDto(updated));
  }

  async listAppointments(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = patientAppointmentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors);
    }
    const result = await patientsService.listAppointments(req.authUser.id, parsed.data);
    sendSuccess(res, result);
  }

  async getRescheduleSlots(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const slots = await patientsService.getRescheduleSlots(req.authUser.id, parsedId.data);
    sendSuccess(res, slots);
  }

  async getRescheduleSessions(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const sessions = await patientsService.getRescheduleSessions(req.authUser.id, parsedId.data);
    sendSuccess(res, sessions);
  }

  async getCancellationPreview(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const preview = await patientsService.getCancellationPreview(req.authUser.id, parsedId.data);
    sendSuccess(res, preview);
  }

  async getAppointmentHistory(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const history = await patientsService.getAppointmentAudit(req.authUser.id, parsedId.data);
    sendSuccess(res, history);
  }

  async cancelAppointment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const result = await patientsService.cancelAppointment(
      req.authUser.id,
      req.authUser.email,
      parsedId.data,
      req.body as PatientCancelAppointmentInput,
    );
    sendSuccess(res, result);
  }

  async rescheduleAppointment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const updated = await patientsService.rescheduleAppointment(
      req.authUser.id,
      req.authUser.email,
      parsedId.data,
      req.body as PatientRescheduleAppointmentInput,
    );
    sendSuccess(res, updated);
  }

  async listPayments(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = patientPaymentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors);
    }
    const payments = await patientsService.listPayments(req.authUser.id, parsed.data);
    sendSuccess(res, payments);
  }

  async getReceipt(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.paymentId);
    if (!parsedId.success) throw new BadRequestError('Invalid payment ID', 'INVALID_ID');

    const receipt = await patientsService.getReceipt(req.authUser.id, parsedId.data);

    if (req.query.format === 'html' || req.query.download === 'true') {
      const html = renderReceiptHtml(receipt);
      const safeFileRef = receipt.receiptNumber.replace(/[^A-Za-z0-9_-]/g, '');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (req.query.download === 'true') {
        res.setHeader('Content-Disposition', `attachment; filename="receipt-${safeFileRef}.html"`);
      }
      res.status(200).send(html);
      return;
    }

    sendSuccess(res, receipt);
  }
}

export const patientsController = new PatientsController();
