import { Writable } from 'node:stream';
import pino from 'pino';
import { env } from './env';

const devPrettyStream = new Writable({
  write(chunk, _encoding, callback) {
    try {
      const parsed = JSON.parse(chunk.toString()) as {
        level?: number;
        time?: number;
        msg?: string;
        err?: { message?: string };
      };
      const lvl =
        (parsed.level ?? 30) >= 50
          ? 'ERROR'
          : (parsed.level ?? 30) >= 40
            ? 'WARN'
            : (parsed.level ?? 30) >= 30
              ? 'INFO'
              : 'DEBUG';
      const ts = parsed.time
        ? new Date(parsed.time).toTimeString().slice(0, 8)
        : new Date().toTimeString().slice(0, 8);
      const errSuffix = parsed.err?.message ? ` (${parsed.err.message})` : '';
      process.stdout.write(`[${ts} ${lvl}] ${parsed.msg ?? ''}${errSuffix}\n`);
    } catch {
      process.stdout.write(chunk);
    }
    callback();
  },
});

const baseOptions: pino.LoggerOptions = {
  level:
    env.NODE_ENV === 'test'
      ? 'silent'
      : env.LOG_LEVEL ?? (env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.password_hash',
      '*.token',
      '*.accessToken',
      '*.refreshToken',
      '*.resetToken',
      '*.tokenHash',
      '*.keySecret',
      '*.apiSecret',
      '*.cloudinaryApiSecret',
      '*.webhookSecret',
      '*.secret',
      '*.razorpaySignature',
      '*.razorpay_signature',
    ],
    remove: true,
  },
};

export const logger =
  env.NODE_ENV === 'development' ? pino(baseOptions, devPrettyStream) : pino(baseOptions);
