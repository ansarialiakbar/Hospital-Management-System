import type { NextFunction, Request, Response } from 'express';
import type { ApiSuccessResponse } from '@hms/shared';

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): void {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
  };
  res.status(statusCode).json(payload);
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res, next).catch(next);
  };
}
