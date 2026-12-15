import type { Request, Response } from 'express';
import {
  AUTH_COOKIE_NAMES,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterDoctorInput,
  type RegisterPatientInput,
  type ResetPasswordInput,
} from '@hms/shared';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { authService, type RequestMetadata } from './auth.service';

function extractMeta(req: Request): RequestMetadata {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
  };
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const cookieBase = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.COOKIE_SECURE,
    path: '/',
  };

  res.cookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, accessToken, {
    ...cookieBase,
    maxAge: 15 * 60 * 1000,
  });

  res.cookie(AUTH_COOKIE_NAMES.REFRESH_TOKEN, refreshToken, {
    ...cookieBase,
    maxAge: env.JWT_REFRESH_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookies(res: Response): void {
  const cookieBase = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.COOKIE_SECURE,
    path: '/',
  };

  res.clearCookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, cookieBase);
  res.clearCookie(AUTH_COOKIE_NAMES.REFRESH_TOKEN, cookieBase);
}

export class AuthController {
  async registerPatient(req: Request, res: Response): Promise<void> {
    const result = await authService.registerPatient(req.body as RegisterPatientInput, extractMeta(req));
    setAuthCookies(res, result.accessToken, result.refreshToken);
    sendSuccess(res, result.me, 201);
  }

  async registerDoctor(req: Request, res: Response): Promise<void> {
    const result = await authService.registerDoctor(req.body as RegisterDoctorInput, extractMeta(req));
    setAuthCookies(res, result.accessToken, result.refreshToken);
    sendSuccess(res, result.me, 201);
  }

  async login(req: Request, res: Response): Promise<void> {
    const result = await authService.login(req.body as LoginInput, extractMeta(req));
    setAuthCookies(res, result.accessToken, result.refreshToken);
    sendSuccess(res, result.me);
  }

  async refresh(req: Request, res: Response): Promise<void> {
    const refreshToken = req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN] as string | undefined;
    if (!refreshToken) {
      throw new UnauthorizedError('Refresh token missing', 'REFRESH_TOKEN_MISSING');
    }
    const result = await authService.refresh(refreshToken, extractMeta(req));
    setAuthCookies(res, result.accessToken, result.refreshToken);
    sendSuccess(res, result.me);
  }

  async logout(req: Request, res: Response): Promise<void> {
    const refreshToken = req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN] as string | undefined;
    await authService.logout(refreshToken);
    clearAuthCookies(res);
    sendSuccess(res, { message: 'Logged out successfully' });
  }

  async forgotPassword(req: Request, res: Response): Promise<void> {
    const data = await authService.forgotPassword(req.body as ForgotPasswordInput);
    sendSuccess(res, data);
  }

  async resetPassword(req: Request, res: Response): Promise<void> {
    const data = await authService.resetPassword(req.body as ResetPasswordInput);
    clearAuthCookies(res);
    sendSuccess(res, data);
  }

  async me(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new UnauthorizedError();
    }
    const data = await authService.getMe(req.authUser.id);
    sendSuccess(res, data);
  }
}

export const authController = new AuthController();
