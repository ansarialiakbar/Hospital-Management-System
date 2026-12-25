import { Router } from 'express';
import {
  adminCancelAppointmentSchema,
  adminCreateClinicSchema,
  adminCreateServiceCatalogSchema,
  adminCreateSpecializationSchema,
  adminDoctorStatusUpdateSchema,
  adminUpdateClinicSchema,
  adminUpdateContactSettingsSchema,
  adminUpdateIssueSchema,
  adminUpdateServiceCatalogSchema,
  adminUpdateSpecializationSchema,
  adminUserStatusUpdateSchema,
  doctorApprovalDecisionSchema,
  initiateRefundSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { adminTestimonialsRouter } from '../testimonials/testimonials.routes';
import { adminController } from './admin.controller';

export const adminRouter = Router();

// Strict RBAC guard: only ADMIN users may access administrative endpoints
adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get(
  '/dashboard',
  asyncHandler((req, res) => adminController.getDashboard(req, res)),
);

adminRouter.get(
  '/doctors',
  asyncHandler((req, res) => adminController.listDoctors(req, res)),
);

adminRouter.patch(
  '/doctors/:doctorId/approval',
  validateBody(doctorApprovalDecisionSchema),
  asyncHandler((req, res) => adminController.decideDoctorApproval(req, res)),
);

adminRouter.patch(
  '/doctors/:doctorId/status',
  validateBody(adminDoctorStatusUpdateSchema),
  asyncHandler((req, res) => adminController.updateDoctorStatus(req, res)),
);

adminRouter.get(
  '/patients',
  asyncHandler((req, res) => adminController.listPatients(req, res)),
);

adminRouter.patch(
  '/patients/:patientId/status',
  validateBody(adminUserStatusUpdateSchema),
  asyncHandler((req, res) => adminController.updatePatientStatus(req, res)),
);

adminRouter.get(
  '/specializations',
  asyncHandler((req, res) => adminController.listSpecializations(req, res)),
);

adminRouter.post(
  '/specializations',
  validateBody(adminCreateSpecializationSchema),
  asyncHandler((req, res) => adminController.createSpecialization(req, res)),
);

adminRouter.patch(
  '/specializations/:specializationId',
  validateBody(adminUpdateSpecializationSchema),
  asyncHandler((req, res) => adminController.updateSpecialization(req, res)),
);

adminRouter.delete(
  '/specializations/:specializationId',
  asyncHandler((req, res) => adminController.deleteSpecialization(req, res)),
);

adminRouter.get(
  '/services',
  asyncHandler((req, res) => adminController.listServices(req, res)),
);

adminRouter.post(
  '/services',
  validateBody(adminCreateServiceCatalogSchema),
  asyncHandler((req, res) => adminController.createService(req, res)),
);

adminRouter.patch(
  '/services/:serviceId',
  validateBody(adminUpdateServiceCatalogSchema),
  asyncHandler((req, res) => adminController.updateService(req, res)),
);

adminRouter.delete(
  '/services/:serviceId',
  asyncHandler((req, res) => adminController.deleteService(req, res)),
);

adminRouter.get(
  '/clinics',
  asyncHandler((req, res) => adminController.listClinics(req, res)),
);

adminRouter.post(
  '/clinics',
  validateBody(adminCreateClinicSchema),
  asyncHandler((req, res) => adminController.createClinic(req, res)),
);

adminRouter.patch(
  '/clinics/:clinicId',
  validateBody(adminUpdateClinicSchema),
  asyncHandler((req, res) => adminController.updateClinic(req, res)),
);

adminRouter.delete(
  '/clinics/:clinicId',
  asyncHandler((req, res) => adminController.deleteClinic(req, res)),
);

adminRouter.get(
  '/appointments',
  asyncHandler((req, res) => adminController.listAppointments(req, res)),
);

adminRouter.post(
  '/appointments/:appointmentId/cancel',
  validateBody(adminCancelAppointmentSchema),
  asyncHandler((req, res) => adminController.cancelAppointment(req, res)),
);

adminRouter.get(
  '/payments',
  asyncHandler((req, res) => adminController.listPayments(req, res)),
);

adminRouter.post(
  '/payments/:paymentId/refund',
  validateBody(initiateRefundSchema),
  asyncHandler((req, res) => adminController.initiateRefund(req, res)),
);

adminRouter.post(
  '/payments/:paymentId/reconcile-refund',
  asyncHandler((req, res) => adminController.reconcileRefund(req, res)),
);

adminRouter.get(
  '/refunds',
  asyncHandler((req, res) => adminController.listRefunds(req, res)),
);

adminRouter.get(
  '/issues',
  asyncHandler((req, res) => adminController.listIssues(req, res)),
);

adminRouter.patch(
  '/issues/:issueId',
  validateBody(adminUpdateIssueSchema),
  asyncHandler((req, res) => adminController.updateIssue(req, res)),
);

adminRouter.get(
  '/audit-logs',
  asyncHandler((req, res) => adminController.listAuditLogs(req, res)),
);

adminRouter.use('/testimonials', adminTestimonialsRouter);

adminRouter.get(
  '/settings/contact',
  asyncHandler((req, res) => adminController.getContactSettings(req, res)),
);

adminRouter.put(
  '/settings/contact',
  validateBody(adminUpdateContactSettingsSchema),
  asyncHandler((req, res) => adminController.updateContactSettings(req, res)),
);
