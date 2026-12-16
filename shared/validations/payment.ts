import { z } from 'zod';

export const createPaymentOrderSchema = z.object({
  appointmentId: z.string().uuid('Invalid appointment ID'),
});

export const verifyRazorpayPaymentSchema = z.object({
  appointmentId: z.string().uuid('Invalid appointment ID'),
  razorpayOrderId: z.string().trim().min(1, 'Razorpay order ID is required').max(64),
  razorpayPaymentId: z.string().trim().min(1, 'Razorpay payment ID is required').max(64),
  razorpaySignature: z.string().trim().min(1, 'Razorpay signature is required').max(256),
});

export const paymentFailureReportSchema = z.object({
  appointmentId: z.string().uuid('Invalid appointment ID'),
  razorpayOrderId: z.string().trim().min(1, 'Razorpay order ID is required').max(64),
  code: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
});

export const initiateRefundSchema = z.object({
  amountPaise: z.number().int().positive('Refund amount must be positive').optional(),
  reason: z.string().trim().min(3, 'Refund reason must be at least 3 characters').max(500),
});

export type CreatePaymentOrderInput = z.infer<typeof createPaymentOrderSchema>;
export type VerifyRazorpayPaymentInput = z.infer<typeof verifyRazorpayPaymentSchema>;
export type PaymentFailureReportInput = z.infer<typeof paymentFailureReportSchema>;
export type InitiateRefundInput = z.infer<typeof initiateRefundSchema>;
