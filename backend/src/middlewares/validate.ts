import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { BadRequestError } from '../utils/errors';

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        new BadRequestError('Validation failed', 'VALIDATION_ERROR', result.error.flatten().fieldErrors),
      );
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(
        new BadRequestError('Invalid query parameters', 'VALIDATION_ERROR', result.error.flatten().fieldErrors),
      );
      return;
    }
    req.query = result.data;
    next();
  };
}
