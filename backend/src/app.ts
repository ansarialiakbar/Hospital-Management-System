import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { apiRateLimiter } from './middlewares/rateLimit';
import { csrfOriginGuard, sensitiveNoCacheHeaders } from './middlewares/security';
import { apiV1Router } from './routes';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        serializers: {
          req: (req) => ({ method: req.method, url: req.url }),
          res: (res) => ({ statusCode: res.statusCode }),
        },
        customLogLevel: (_req, res, err) => {
          if (err || res.statusCode >= 500) return 'error';
          if (res.statusCode >= 400) return 'warn';
          return 'info';
        },
        customSuccessMessage: (req, res, responseTime) =>
          `${req.method} ${req.url} -> ${res.statusCode} (${Math.round(responseTime)}ms)`,
        customErrorMessage: (req, res, err) =>
          `${req.method} ${req.url} -> ${res.statusCode} (${err.message})`,
      }),
    );
  }

  app.use(cookieParser());
  app.use(apiRateLimiter);
  app.use(sensitiveNoCacheHeaders);
  app.use(csrfOriginGuard);
  // Preserve exact raw JSON bytes for Razorpay webhook HMAC-SHA256 verification
  app.use(
    '/api/v1/payments/webhook/razorpay',
    express.raw({ type: 'application/json', limit: '1mb' }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1', apiV1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
