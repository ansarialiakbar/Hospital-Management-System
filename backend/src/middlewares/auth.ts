import type { NextFunction, Request, Response } from 'express';
import { AUTH_COOKIE_NAMES, type UserRole } from '@hms/shared';
import { db } from '../config/db';
import { verifyAccessToken } from '../utils/crypto';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AuthenticatedRequestUser {
  id: string;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedRequestUser;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      throw new UnauthorizedError('Authentication required');
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired access token');
    }

    const user = await db('users')
      .select('id', 'email', 'role', 'is_active', 'deleted_at')
      .where({ id: decoded.sub })
      .first();

    if (!user || !user.is_active || user.deleted_at) {
      throw new UnauthorizedError('Account is inactive or no longer exists');
    }

    req.authUser = {
      id: user.id as string,
      email: user.email as string,
      role: user.role as UserRole,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      next(new ForbiddenError('You do not have permission to access this resource'));
      return;
    }

    next();
  };
}
