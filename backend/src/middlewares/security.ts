import type { NextFunction, Request, Response } from 'express';
import { AUTH_COOKIE_NAMES } from '@hms/shared';
import { env } from '../config/env';
import { ForbiddenError } from '../utils/errors';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseAllowedOrigins(): Set<string> {
  return new Set(
    env.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim().replace(/\/+$/, '').toLowerCase())
      .filter(Boolean),
  );
}

function extractRequestOrigin(req: Request): string | null {
  const originHeader = req.get('origin');
  if (originHeader && originHeader !== 'null') {
    return originHeader.trim().replace(/\/+$/, '').toLowerCase();
  }
  const refererHeader = req.get('referer');
  if (refererHeader) {
    try {
      const parsed = new URL(refererHeader);
      return `${parsed.protocol}//${parsed.host}`.toLowerCase();
    } catch {
      return 'invalid-referer';
    }
  }
  return null;
}

/**
 * Defense-in-depth CSRF origin check for cookie-authenticated state-changing endpoints.
 * Signed Razorpay webhooks and Authorization-header API calls are exempt from Origin checks.
 */
export function csrfOriginGuard(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (req.originalUrl.startsWith('/api/v1/payments/webhook/')) {
    next();
    return;
  }

  const hasAuthCookie = Boolean(
    req.cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN] ||
      req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN],
  );
  if (!hasAuthCookie) {
    next();
    return;
  }

  const requestOrigin = extractRequestOrigin(req);
  if (!requestOrigin) {
    next();
    return;
  }

  const allowedOrigins = parseAllowedOrigins();
  if (!allowedOrigins.has(requestOrigin)) {
    next(
      new ForbiddenError(
        'Cross-origin state-changing request blocked by CSRF protection',
        'CSRF_ORIGIN_MISMATCH',
      ),
    );
    return;
  }

  next();
}

export function sensitiveNoCacheHeaders(req: Request, res: Response, next: NextFunction): void {
  const path = req.originalUrl;
  const isSensitive =
    path.startsWith('/api/v1/auth') ||
    path.startsWith('/api/v1/patients') ||
    path.startsWith('/api/v1/doctor') ||
    path.startsWith('/api/v1/payments') ||
    path.startsWith('/api/v1/admin') ||
    path.startsWith('/api/v1/queue') ||
    path.startsWith('/api/v1/notifications') ||
    path.startsWith('/api/v1/issues');

  if (isSensitive) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }

  next();
}
