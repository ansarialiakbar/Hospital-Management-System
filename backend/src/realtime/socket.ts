import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { AUTH_COOKIE_NAMES, type UserRole } from '@hms/shared';
import { db } from '../config/db';
import { env, parseTrustedOrigins } from '../config/env';
import { logger } from '../config/logger';
import { verifyAccessToken } from '../utils/crypto';

let ioServer: SocketIOServer | null = null;

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  ioServer = new SocketIOServer(httpServer, {
    cors: {
      origin: parseTrustedOrigins(env.CORS_ORIGIN),
      credentials: true,
    },
  });

  ioServer.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token =
        cookies[AUTH_COOKIE_NAMES.ACCESS_TOKEN] ??
        (typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : undefined);

      if (!token) {
        return next(new Error('Unauthorized'));
      }

      const decoded = verifyAccessToken(token);
      const user = await db('users')
        .select<{ id: string; role: UserRole; is_active: boolean; deleted_at: Date | null }>(
          'id',
          'role',
          'is_active',
          'deleted_at',
        )
        .where({ id: decoded.sub })
        .first();

      if (!user || !user.is_active || user.deleted_at) {
        return next(new Error('Unauthorized'));
      }

      socket.data.userId = user.id;
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  ioServer.on('connection', async (socket) => {
    const userId = String(socket.data.userId ?? '');
    const role = String(socket.data.role ?? '');

    if (role === 'DOCTOR') {
      const doc = await db('doctors').where({ user_id: userId }).first<{ id: string }>('id');
      if (doc) {
        await socket.join(`doctor:${doc.id}`);
      }
    }

    socket.on('queue:subscribe', async (payload: { appointmentId?: string }) => {
      try {
        const appointmentId = payload?.appointmentId;
        if (!appointmentId || typeof appointmentId !== 'string') return;

        const appt = await db('appointments as a')
          .join('patients as p', 'a.patient_id', 'p.id')
          .join('doctors as d', 'a.doctor_id', 'd.id')
          .where('a.id', appointmentId)
          .select<{ id: string; doctor_id: string; patient_user_id: string; doctor_user_id: string }>(
            'a.id',
            'a.doctor_id',
            'p.user_id as patient_user_id',
            'd.user_id as doctor_user_id',
          )
          .first();

        if (!appt) return;
        const canAccess =
          role === 'ADMIN' || appt.patient_user_id === userId || appt.doctor_user_id === userId;
        if (!canAccess) return;

        await socket.join(`appointment:${appt.id}`);
        await socket.join(`doctor:${appt.doctor_id}`);
      } catch (err) {
        logger.warn({ err, userId }, 'Failed to subscribe socket to appointment queue room');
      }
    });
  });

  return ioServer;
}

export function emitQueueUpdated(doctorId: string, queueDate: string): void {
  if (!ioServer) return;
  ioServer.to(`doctor:${doctorId}`).emit('queue:updated', {
    doctorId,
    queueDate,
    updatedAt: new Date().toISOString(),
  });
}

export async function closeSocketServer(): Promise<void> {
  if (ioServer) {
    await new Promise<void>((resolve) => {
      ioServer!.close(() => resolve());
    });
    ioServer = null;
  }
}
