import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env, parseTrustedOrigins } from './config/env';
import { logger } from './config/logger';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { apiRateLimiter } from './middlewares/rateLimit';
import { csrfOriginGuard, sensitiveNoCacheHeaders } from './middlewares/security';
import { apiV1Router } from './routes';

export function createApp(): Express {
  const app = express();
  const trustedOrigins = new Set(parseTrustedOrigins(env.CORS_ORIGIN).map((o) => o.toLowerCase()));

  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (!requestOrigin) {
          callback(null, true);
          return;
        }
        const normalized = requestOrigin.trim().replace(/\/+$/, '').toLowerCase();
        if (trustedOrigins.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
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
