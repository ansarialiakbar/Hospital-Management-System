import type { Request, Response } from 'express';
import { z } from 'zod';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { paymentsService } from './payments.service';

const uuidSchema = z.string().uuid('Invalid identifier format');

export class PaymentsController {
  async createOrder(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const order = await paymentsService.createOrderForAppointment(
      req.authUser.id,
      req.body.appointmentId,
    );
    sendSuccess(res, order, 201);
  }

  async verifyPayment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const verified = await paymentsService.verifyCheckoutPayment(req.authUser.id, req.body);
    sendSuccess(res, verified);
  }

  async reportFailure(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const outcome = await paymentsService.reportCheckoutFailure(req.authUser.id, req.body);
    sendSuccess(res, outcome);
  }

  async reconcile(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.appointmentId);
    if (!parsedId.success) throw new BadRequestError('Invalid appointment ID', 'INVALID_ID');

    const userId = req.authUser.role === 'ADMIN' ? null : req.authUser.id;
    const outcome = await paymentsService.reconcileAppointmentPayment(userId, parsedId.data);
    sendSuccess(res, outcome);
  }

  async initiateRefund(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.paymentId);
    if (!parsedId.success) throw new BadRequestError('Invalid payment ID', 'INVALID_ID');

    const refund = await paymentsService.initiateRefund({
      paymentId: parsedId.data,
      amountPaise: req.body.amountPaise,
      reason: req.body.reason,
      initiatedByUserId: req.authUser.id,
    });
    sendSuccess(res, refund, 201);
  }

  async reconcileRefund(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.paymentId);
    if (!parsedId.success) throw new BadRequestError('Invalid payment ID', 'INVALID_ID');

    const userId = req.authUser.role === 'ADMIN' ? null : req.authUser.id;
    const outcome = await paymentsService.reconcilePaymentRefunds(userId, parsedId.data);
    sendSuccess(res, outcome);
  }

  async webhook(req: Request, res: Response): Promise<void> {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

    const signature = String(req.header('x-razorpay-signature') ?? '');
    const eventIdHeader = req.header('x-razorpay-event-id');

    const result = await paymentsService.handleRazorpayWebhook({
      rawBody,
      signature,
      eventIdHeader,
    });
    sendSuccess(res, result);
  }
}

export const paymentsController = new PaymentsController();
