import dns from 'node:dns';
import net from 'node:net';
import { closeDb } from './config/db';

dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily?.(false);
import { env } from './config/env';
import { logger } from './config/logger';
import { closeRedis } from './config/redis';
import { closeBookingExpiryQueue } from './modules/appointments/booking-expiry.queue';
import { closeNotificationQueue } from './modules/notifications/notifications.queue';
import { closePaymentReconciliationQueue } from './modules/payments/payment-reconciliation.queue';
import { closeSocketServer, initSocketServer } from './realtime/socket';
import { createApp } from './app';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'HMS backend server listening');
});

initSocketServer(server);

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down backend server');
  await closeSocketServer();
  server.close(async () => {
    await closeBookingExpiryQueue();
    await closePaymentReconciliationQueue();
    await closeNotificationQueue();
    await closeRedis();
    await closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
