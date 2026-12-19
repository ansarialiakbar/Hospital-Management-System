import { Router } from 'express';
import {
  createPaymentOrderSchema,
  initiateRefundSchema,
  paymentFailureReportSchema,
  verifyRazorpayPaymentSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { bookingRateLimiter } from '../../middlewares/rateLimit';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { paymentsController } from './payments.controller';

export const paymentsRouter = Router();

// Webhook uses raw body verified via X-Razorpay-Signature (configured before express.json in app.ts)
paymentsRouter.post(
  '/webhook/razorpay',
  asyncHandler((req, res) => paymentsController.webhook(req, res)),
);

paymentsRouter.post(
  '/create-order',
  authenticate,
  requireRole('PATIENT'),
  bookingRateLimiter,
  validateBody(createPaymentOrderSchema),
  asyncHandler((req, res) => paymentsController.createOrder(req, res)),
);

paymentsRouter.post(
  '/verify',
  authenticate,
  requireRole('PATIENT'),
  bookingRateLimiter,
  validateBody(verifyRazorpayPaymentSchema),
  asyncHandler((req, res) => paymentsController.verifyPayment(req, res)),
);

paymentsRouter.post(
  '/failure',
  authenticate,
  requireRole('PATIENT'),
  validateBody(paymentFailureReportSchema),
  asyncHandler((req, res) => paymentsController.reportFailure(req, res)),
);

paymentsRouter.post(
  '/:appointmentId/reconcile',
  authenticate,
  requireRole('PATIENT', 'ADMIN'),
  bookingRateLimiter,
  asyncHandler((req, res) => paymentsController.reconcile(req, res)),
);

paymentsRouter.post(
  '/:paymentId/refund',
  authenticate,
  requireRole('ADMIN'),
  validateBody(initiateRefundSchema),
  asyncHandler((req, res) => paymentsController.initiateRefund(req, res)),
);

paymentsRouter.post(
  '/:paymentId/reconcile-refund',
  authenticate,
  requireRole('PATIENT', 'ADMIN'),
  bookingRateLimiter,
  asyncHandler((req, res) => paymentsController.reconcileRefund(req, res)),
);
