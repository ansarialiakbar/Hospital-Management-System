import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { BadRequestError } from '../utils/errors';

function formatFieldLabel(field: string): string {
  return field
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

export function buildValidationSummary(
  fieldErrors: Record<string, string[] | undefined>,
  formErrors: string[] = [],
): string {
  const messages: string[] = [];
  for (const [field, errs] of Object.entries(fieldErrors)) {
    if (errs && errs.length > 0) {
      messages.push(`${formatFieldLabel(field)}: ${errs[0]}`);
    }
  }
  if (messages.length === 0 && formErrors.length > 0) {
    return formErrors[0] ?? 'Validation failed';
  }
  return messages.length > 0 ? messages.join(' | ') : 'Validation failed';
}

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const flattened = result.error.flatten();
      next(
        new BadRequestError(
          buildValidationSummary(flattened.fieldErrors, flattened.formErrors),
          'VALIDATION_ERROR',
          flattened.fieldErrors,
        ),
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
      const flattened = result.error.flatten();
      next(
        new BadRequestError(
          buildValidationSummary(flattened.fieldErrors, flattened.formErrors),
          'VALIDATION_ERROR',
          flattened.fieldErrors,
        ),
      );
      return;
    }
    req.query = result.data;
    next();
  };
}
