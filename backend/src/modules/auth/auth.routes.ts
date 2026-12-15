import { Router } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerDoctorSchema,
  registerPatientSchema,
  resetPasswordSchema,
} from '@hms/shared';
import { authenticate } from '../../middlewares/auth';
import { authRateLimiter, passwordResetRateLimiter } from '../../middlewares/rateLimit';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { authController } from './auth.controller';

export const authRouter = Router();

authRouter.post(
  '/register/patient',
  authRateLimiter,
  validateBody(registerPatientSchema),
  asyncHandler((req, res) => authController.registerPatient(req, res)),
);

authRouter.post(
  '/register/doctor',
  authRateLimiter,
  validateBody(registerDoctorSchema),
  asyncHandler((req, res) => authController.registerDoctor(req, res)),
);

authRouter.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  asyncHandler((req, res) => authController.login(req, res)),
);

authRouter.post(
  '/refresh',
  authRateLimiter,
  asyncHandler((req, res) => authController.refresh(req, res)),
);

authRouter.post(
  '/logout',
  asyncHandler((req, res) => authController.logout(req, res)),
);

authRouter.post(
  '/forgot-password',
  passwordResetRateLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler((req, res) => authController.forgotPassword(req, res)),
);

authRouter.post(
  '/reset-password',
  passwordResetRateLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler((req, res) => authController.resetPassword(req, res)),
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler((req, res) => authController.me(req, res)),
);
