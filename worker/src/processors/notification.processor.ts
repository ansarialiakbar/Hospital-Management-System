import type { Knex } from 'knex';
import nodemailer from 'nodemailer';
import type { NotificationChannel, NotificationStatus } from '@hms/shared';
import { workerDb, workerEnv, workerLogger } from '../config';

export interface NotificationRow {
  id: string;
  user_id: string;
  channel: NotificationChannel;
  event_type: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: NotificationStatus;
  attempts: number;
  max_attempts: number;
}

export interface NotificationTransport {
  send(notification: NotificationRow): Promise<{ providerMessageId: string }>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmailHtml(subject: string, body: string): string {
  const safeSubject = escapeHtml(subject);
  const paragraphs = body
    .split('\n')
    .map((line) => `<p style="margin:0 0 8px 0;color:#334155;font-size:14px;">${escapeHtml(line)}</p>`)
    .join('');

  return `<!DOCTYPE html>
<html>
  <body style="font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;padding:24px;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
      <div style="color:#0f766e;font-weight:700;font-size:16px;margin-bottom:12px;">HMS Health</div>
      <h2 style="margin:0 0 16px 0;color:#0f172a;font-size:18px;">${safeSubject}</h2>
      ${paragraphs}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 12px 0;" />
      <p style="margin:0;color:#64748b;font-size:12px;">This is an automated service message from HMS Health.</p>
    </div>
  </body>
</html>`;
}

async function sendSmtpEmail(notification: NotificationRow): Promise<{ providerMessageId: string }> {
  const host = workerEnv.SMTP_HOST?.trim();
  const port = workerEnv.SMTP_PORT ?? 1025;
  if (!host) {
    throw new Error('SMTP_HOST is not configured for email delivery');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: workerEnv.SMTP_SECURE,
    auth:
      workerEnv.SMTP_USER && workerEnv.SMTP_PASS
        ? { user: workerEnv.SMTP_USER, pass: workerEnv.SMTP_PASS }
        : undefined,
  });

  const subject = notification.subject ?? `HMS Health: ${notification.event_type}`;
  const info = await transporter.sendMail({
    from: workerEnv.SMTP_FROM,
    to: notification.recipient,
    subject,
    text: notification.body,
    html: renderEmailHtml(subject, notification.body),
  });

  return { providerMessageId: info.messageId || `smtp-${notification.id}` };
}

async function sendTwilioMessage(params: {
  to: string;
  from: string;
  body: string;
}): Promise<{ providerMessageId: string }> {
  const sid = workerEnv.TWILIO_ACCOUNT_SID?.trim();
  const token = workerEnv.TWILIO_AUTH_TOKEN?.trim();
  if (!sid || !token || !params.from) {
    throw new Error('Twilio credentials are incomplete');
  }

  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const formBody = new URLSearchParams({
    To: params.to,
    From: params.from,
    Body: params.body,
  });

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formBody.toString(),
    },
  );

  const data = (await response.json().catch(() => null)) as { sid?: string; message?: string } | null;
  if (!response.ok || !data?.sid) {
    throw new Error(data?.message ?? `Twilio API failed with status ${response.status}`);
  }

  return { providerMessageId: data.sid };
}

async function sendSmsNotification(notification: NotificationRow): Promise<{ providerMessageId: string }> {
  if (workerEnv.SMS_PROVIDER === 'none') {
    throw new Error('SMS provider is disabled (SMS_PROVIDER=none)');
  }

  if (workerEnv.SMS_PROVIDER === 'log') {
    workerLogger.info(
      {
        notificationId: notification.id,
        channel: 'SMS',
        to: notification.recipient,
        eventType: notification.event_type,
      },
      notification.body,
    );
    return { providerMessageId: `sms-log-${notification.id}` };
  }

  if (workerEnv.SMS_PROVIDER === 'twilio') {
    return sendTwilioMessage({
      to: notification.recipient,
      from: workerEnv.TWILIO_SMS_FROM?.trim() ?? '',
      body: notification.body,
    });
  }

  const webhookUrl = workerEnv.SMS_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    throw new Error('SMS_WEBHOOK_URL is required when SMS_PROVIDER=webhook');
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(workerEnv.SMS_WEBHOOK_TOKEN
        ? { Authorization: `Bearer ${workerEnv.SMS_WEBHOOK_TOKEN}` }
        : {}),
    },
    body: JSON.stringify({
      notificationId: notification.id,
      to: notification.recipient,
      eventType: notification.event_type,
      subject: notification.subject,
      body: notification.body,
    }),
  });

  if (!res.ok) {
    throw new Error(`SMS webhook returned status ${res.status}`);
  }
  return { providerMessageId: `sms-webhook-${notification.id}` };
}

async function sendWhatsAppNotification(
  notification: NotificationRow,
): Promise<{ providerMessageId: string }> {
  if (workerEnv.WHATSAPP_PROVIDER === 'none') {
    throw new Error('WhatsApp provider is not configured');
  }

  if (workerEnv.WHATSAPP_PROVIDER === 'twilio') {
    const toNumber = notification.recipient.startsWith('whatsapp:')
      ? notification.recipient
      : `whatsapp:${notification.recipient}`;
    const fromRaw = workerEnv.TWILIO_WHATSAPP_FROM?.trim() ?? '';
    const fromNumber = fromRaw.startsWith('whatsapp:') ? fromRaw : `whatsapp:${fromRaw}`;
    return sendTwilioMessage({
      to: toNumber,
      from: fromNumber,
      body: notification.body,
    });
  }

  const token = workerEnv.WHATSAPP_META_ACCESS_TOKEN?.trim();
  const phoneId = workerEnv.WHATSAPP_META_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneId) {
    throw new Error('Meta WhatsApp Cloud API credentials are incomplete');
  }

  const response = await fetch(
    `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: notification.recipient.replace(/\D/g, ''),
        type: 'text',
        text: { body: notification.body },
      }),
    },
  );

  const data = (await response.json().catch(() => null)) as
    | { messages?: Array<{ id?: string }>; error?: { message?: string } }
    | null;

  const messageId = data?.messages?.[0]?.id;
  if (!response.ok || !messageId) {
    throw new Error(
      data?.error?.message ?? `WhatsApp Cloud API failed with status ${response.status}`,
    );
  }

  return { providerMessageId: messageId };
}

export const defaultNotificationTransport: NotificationTransport = {
  async send(notification: NotificationRow) {
    switch (notification.channel) {
      case 'EMAIL':
        return sendSmtpEmail(notification);
      case 'SMS':
        return sendSmsNotification(notification);
      case 'WHATSAPP':
        return sendWhatsAppNotification(notification);
      case 'IN_APP':
        return { providerMessageId: `in-app-${notification.id}` };
    }
  },
};

export async function processNotificationById(
  notificationId: string,
  db: Knex = workerDb,
  transport: NotificationTransport = defaultNotificationTransport,
): Promise<'SENT' | 'SKIPPED' | 'FAILED'> {
  const record = await db<NotificationRow>('notifications').where({ id: notificationId }).first();
  if (!record) {
    return 'SKIPPED';
  }

  if (record.status === 'SENT' || record.status === 'READ') {
    return 'SKIPPED';
  }

  if (record.attempts >= record.max_attempts) {
    return 'SKIPPED';
  }

  await db('notifications').where({ id: notificationId }).update({
    status: 'PROCESSING',
    attempts: record.attempts + 1,
  });

  try {
    const result = await transport.send(record);
    await db('notifications').where({ id: notificationId }).update({
      status: 'SENT',
      provider_message_id: result.providerMessageId,
      sent_at: db.fn.now(),
      last_error: null,
    });
    return 'SENT';
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown delivery error';
    const nextDelaySeconds = Math.min(300, Math.pow(2, record.attempts + 1) * 5);
    await db('notifications')
      .where({ id: notificationId })
      .update({
        status: 'FAILED',
        last_error: message,
        next_retry_at: db.raw(`NOW() + (? * INTERVAL '1 second')`, [nextDelaySeconds]),
      });
    throw err;
  }
}
