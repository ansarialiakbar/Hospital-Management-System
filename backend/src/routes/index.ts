import { Router } from 'express';
import { db } from '../config/db';
import { env } from '../config/env';
import { getRedisConnection } from '../config/redis';
import { adminRouter } from '../modules/admin/admin.routes';
import { adminService } from '../modules/admin/admin.service';
import { publicTestimonialsRouter } from '../modules/testimonials/testimonials.routes';
import { asyncHandler } from '../utils/response';
import { appointmentsRouter } from '../modules/appointments/appointments.routes';
import { authRouter } from '../modules/auth/auth.routes';
import { availabilityRouter } from '../modules/availability/availability.routes';
import { doctorRouter } from '../modules/doctors/doctors.routes';
import { publicDoctorsRouter } from '../modules/doctors/public-doctors.routes';
import { issuesRouter } from '../modules/issues/issues.routes';
import { notificationsRouter } from '../modules/notifications/notifications.routes';
import { patientsRouter } from '../modules/patients/patients.routes';
import { paymentsRouter } from '../modules/payments/payments.routes';
import { queueRouter } from '../modules/queue/queue.routes';

export const apiV1Router = Router();

apiV1Router.get('/health', async (_req, res) => {
  try {
    await db.raw('SELECT 1');
    res.json({
      success: true,
      data: {
        status: 'ok',
        db: 'connected',
        razorpayMode: env.RAZORPAY_MODE,
        uptimeSeconds: Math.round(process.uptime()),
      },
    });
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'DB_UNAVAILABLE', message: 'Database connection check failed' },
    });
  }
});

apiV1Router.get('/ready', async (_req, res) => {
  let dbConnected = false;
  let redisConnected = false;

  try {
    await db.raw('SELECT 1');
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  try {
    const redis = getRedisConnection();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const pong = await redis.ping();
    redisConnected = pong === 'PONG';
  } catch {
    redisConnected = false;
  }

  if (dbConnected && redisConnected) {
    res.json({
      success: true,
      data: {
        status: 'ready',
        db: 'connected',
        redis: 'connected',
        razorpayMode: env.RAZORPAY_MODE,
      },
    });
    return;
  }

  res.status(503).json({
    success: false,
    error: {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Required infrastructure dependencies are not ready',
      details: {
        db: dbConnected ? 'connected' : 'unavailable',
        redis: redisConnected ? 'connected' : 'unavailable',
      },
    },
  });
});

apiV1Router.get(
  '/public/contact',
  asyncHandler(async (_req, res) => {
    const settings = await adminService.getContactSettings();
    res.json({ success: true, data: settings });
  }),
);

apiV1Router.use('/public/testimonials', publicTestimonialsRouter);
apiV1Router.use('/auth', authRouter);
apiV1Router.use('/patients', patientsRouter);
apiV1Router.use('/doctor', doctorRouter);
apiV1Router.use('/availability', availabilityRouter);
apiV1Router.use('/doctors', publicDoctorsRouter);
apiV1Router.use('/appointments', appointmentsRouter);
apiV1Router.use('/payments', paymentsRouter);
apiV1Router.use('/queue', queueRouter);
apiV1Router.use('/notifications', notificationsRouter);
apiV1Router.use('/issues', issuesRouter);
apiV1Router.use('/admin', adminRouter);
