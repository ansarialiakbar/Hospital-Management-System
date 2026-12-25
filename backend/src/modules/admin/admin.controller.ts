import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  adminAppointmentsQuerySchema,
  adminIssuesQuerySchema,
  adminListQuerySchema,
  adminPaymentsQuerySchema,
  adminRefundsQuerySchema,
  DOCTOR_APPROVAL_STATUSES,
  type AdminCancelAppointmentInput,
  type AdminCreateClinicInput,
  type AdminCreateServiceCatalogInput,
  type AdminCreateSpecializationInput,
  type AdminDoctorStatusUpdateInput,
  type AdminUpdateClinicInput,
  type AdminUpdateContactSettingsInput,
  type AdminUpdateIssueInput,
  type AdminUpdateServiceCatalogInput,
  type AdminUpdateSpecializationInput,
  type AdminUserStatusUpdateInput,
  type DoctorApprovalDecisionInput,
  type InitiateRefundInput,
} from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { paymentsService } from '../payments/payments.service';
import { adminService } from './admin.service';

const uuidSchema = z.string().uuid('Invalid identifier format');
const statusQuerySchema = z.enum(DOCTOR_APPROVAL_STATUSES).optional();

function parseUuidParam(raw: unknown, label = 'ID'): string {
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    throw new BadRequestError(`Invalid ${label} format`, 'INVALID_ID');
  }
  return parsed.data;
}

export class AdminController {
  async getDashboard(_req: Request, res: Response): Promise<void> {
    const overview = await adminService.getDashboardOverview();
    sendSuccess(res, overview);
  }

  async listDoctors(req: Request, res: Response): Promise<void> {
    const parsedStatus = statusQuerySchema.safeParse(req.query.status);
    if (!parsedStatus.success) {
      throw new BadRequestError('Invalid status filter', 'VALIDATION_ERROR');
    }
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const doctors = await adminService.listDoctors({
      approvalStatus: parsedStatus.data,
      q,
    });
    sendSuccess(res, doctors);
  }

  async decideDoctorApproval(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const doctorId = parseUuidParam(req.params.doctorId, 'doctor ID');
    const updated = await adminService.decideDoctorApproval(
      doctorId,
      req.authUser.id,
      req.body as DoctorApprovalDecisionInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async updateDoctorStatus(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const doctorId = parseUuidParam(req.params.doctorId, 'doctor ID');
    const updated = await adminService.updateDoctorStatus(
      doctorId,
      req.authUser.id,
      req.body as AdminDoctorStatusUpdateInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async listPatients(req: Request, res: Response): Promise<void> {
    const parsed = adminListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR');
    }
    const patients = await adminService.listPatients(parsed.data);
    sendSuccess(res, patients);
  }

  async updatePatientStatus(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const patientId = parseUuidParam(req.params.patientId, 'patient ID');
    const result = await adminService.updatePatientStatus(
      patientId,
      req.authUser.id,
      req.body as AdminUserStatusUpdateInput,
      req.ip ?? null,
    );
    sendSuccess(res, result);
  }

  async listSpecializations(req: Request, res: Response): Promise<void> {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const list = await adminService.listSpecializations(q);
    sendSuccess(res, list);
  }

  async createSpecialization(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const created = await adminService.createSpecialization(
      req.authUser.id,
      req.body as AdminCreateSpecializationInput,
      req.ip ?? null,
    );
    sendSuccess(res, created, 201);
  }

  async updateSpecialization(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseUuidParam(req.params.specializationId, 'specialization ID');
    const updated = await adminService.updateSpecialization(
      id,
      req.authUser.id,
      req.body as AdminUpdateSpecializationInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async deleteSpecialization(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseUuidParam(req.params.specializationId, 'specialization ID');
    await adminService.deleteSpecialization(id, req.authUser.id, req.ip ?? null);
    sendSuccess(res, { deleted: true });
  }

  async listServices(req: Request, res: Response): Promise<void> {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const list = await adminService.listServices(q);
    sendSuccess(res, list);
  }

  async createService(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const created = await adminService.createService(
      req.authUser.id,
      req.body as AdminCreateServiceCatalogInput,
      req.ip ?? null,
    );
    sendSuccess(res, created, 201);
  }

  async updateService(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseUuidParam(req.params.serviceId, 'service ID');
    const updated = await adminService.updateService(
      id,
      req.authUser.id,
      req.body as AdminUpdateServiceCatalogInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async deleteService(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseUuidParam(req.params.serviceId, 'service ID');
    await adminService.deleteService(id, req.authUser.id, req.ip ?? null);
    sendSuccess(res, { deleted: true });
  }

  async listClinics(req: Request, res: Response): Promise<void> {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const list = await adminService.listClinics(q);
    sendSuccess(res, list);
  }

  async createClinic(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const created = await adminService.createClinic(
      req.authUser.id,
      req.body as AdminCreateClinicInput,
      req.ip ?? null,
    );
    sendSuccess(res, created, 201);
  }

  async updateClinic(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseUuidParam(req.params.clinicId, 'clinic ID');
    const updated = await adminService.updateClinic(
      id,
      req.authUser.id,
      req.body as AdminUpdateClinicInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async deleteClinic(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseUuidParam(req.params.clinicId, 'clinic ID');
    await adminService.deleteClinic(id, req.authUser.id, req.ip ?? null);
    sendSuccess(res, { deleted: true });
  }

  async listAppointments(req: Request, res: Response): Promise<void> {
    const parsed = adminAppointmentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR');
    }
    const result = await adminService.listAppointments(parsed.data);
    sendSuccess(res, result);
  }

  async cancelAppointment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const appointmentId = parseUuidParam(req.params.appointmentId, 'appointment ID');
    const outcome = await adminService.cancelAppointment(
      appointmentId,
      req.authUser.id,
      req.body as AdminCancelAppointmentInput,
      req.ip ?? null,
    );
    sendSuccess(res, outcome);
  }

  async listPayments(req: Request, res: Response): Promise<void> {
    const parsed = adminPaymentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR');
    }
    const result = await adminService.listPayments(parsed.data);
    sendSuccess(res, result);
  }

  async initiateRefund(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const paymentId = parseUuidParam(req.params.paymentId, 'payment ID');
    const refund = await adminService.initiatePaymentRefund(
      paymentId,
      req.authUser.id,
      req.body as InitiateRefundInput,
      req.ip ?? null,
    );
    sendSuccess(res, refund, 201);
  }

  async reconcileRefund(req: Request, res: Response): Promise<void> {
    const paymentId = parseUuidParam(req.params.paymentId, 'payment ID');
    const outcome = await paymentsService.reconcilePaymentRefunds(null, paymentId);
    sendSuccess(res, outcome);
  }

  async listRefunds(req: Request, res: Response): Promise<void> {
    const parsed = adminRefundsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR');
    }
    const result = await adminService.listRefunds(parsed.data);
    sendSuccess(res, result);
  }

  async listIssues(req: Request, res: Response): Promise<void> {
    const parsed = adminIssuesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR');
    }
    const result = await adminService.listIssues(parsed.data);
    sendSuccess(res, result);
  }

  async updateIssue(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const issueId = parseUuidParam(req.params.issueId, 'issue ID');
    const updated = await adminService.updateIssue(
      issueId,
      req.authUser.id,
      req.body as AdminUpdateIssueInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async listAuditLogs(req: Request, res: Response): Promise<void> {
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;
    const action = typeof req.query.action === 'string' ? req.query.action : undefined;
    const limit =
      typeof req.query.limit === 'string' && Number.isFinite(Number(req.query.limit))
        ? Number(req.query.limit)
        : undefined;
    const logs = await adminService.listAuditLogs({ entityType, action, limit });
    sendSuccess(res, logs);
  }

  async getContactSettings(_req: Request, res: Response): Promise<void> {
    const settings = await adminService.getContactSettings();
    sendSuccess(res, settings);
  }

  async updateContactSettings(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const updated = await adminService.updateContactSettings(
      req.authUser.id,
      req.body as AdminUpdateContactSettingsInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }
}

export const adminController = new AdminController();
