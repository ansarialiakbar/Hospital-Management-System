import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger';
import { AppError } from '../utils/errors';
import { buildValidationSummary } from './validate';

interface PgError extends Error {
  code?: string;
  constraint?: string;
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found',
    },
  });
}

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const flattened = err.flatten();
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: buildValidationSummary(flattened.fieldErrors, flattened.formErrors),
        details: flattened.fieldErrors,
      },
    });
    return;
  }

  const pgErr = err as PgError;
  if (pgErr.code === '23505') {
    res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'A record with these unique details already exists',
      },
    });
    return;
  }

  if (pgErr.code === '23503') {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_REFERENCE',
        message: 'Referenced record does not exist',
      },
    });
    return;
  }

  if (pgErr.code === '22P02' || pgErr.code === '23502' || pgErr.code === '23514') {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'Request contains invalid or out-of-range input values',
      },
    });
    return;
  }

  if (pgErr.code === '40001' || pgErr.code === '40P01') {
    res.status(409).json({
      success: false,
      error: {
        code: 'CONCURRENCY_CONFLICT',
        message: 'A concurrent update conflicted with this request. Please retry.',
      },
    });
    return;
  }

  logger.error({ err, path: req.path, method: req.method }, 'Unhandled API error');
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    },
  });
}
