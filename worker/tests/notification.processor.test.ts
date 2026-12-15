import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import {
  processNotificationById,
  type NotificationRow,
  type NotificationTransport,
} from '../src/processors/notification.processor';

function createMockDb(record: NotificationRow | undefined) {
  const updates: Array<Record<string, unknown>> = [];
  const queryBuilder = {
    where: vi.fn().mockReturnThis(),
    first: vi.fn().mockResolvedValue(record),
    update: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
      updates.push(payload);
      return Promise.resolve(1);
    }),
  };

  const db = Object.assign(vi.fn().mockReturnValue(queryBuilder), {
    fn: { now: () => 'NOW()' },
    raw: (sql: string) => sql,
  }) as unknown as Knex;

  return { db, updates };
}

describe('Notification Processor', () => {
  it('marks pending notification as SENT when transport succeeds', async () => {
    const row: NotificationRow = {
      id: 'notif-1',
      user_id: 'user-1',
      channel: 'EMAIL',
      event_type: 'PASSWORD_RESET',
      recipient: 'patient@hms.local',
      subject: 'Reset password',
      body: 'Reset link',
      status: 'PENDING',
      attempts: 0,
      max_attempts: 5,
    };

    const { db, updates } = createMockDb(row);
    const transport: NotificationTransport = {
      send: vi.fn().mockResolvedValue({ providerMessageId: 'msg-123' }),
    };

    const outcome = await processNotificationById('notif-1', db, transport);
    expect(outcome).toBe('SENT');
    expect(updates[0]).toMatchObject({ status: 'PROCESSING', attempts: 1 });
    expect(updates[1]).toMatchObject({ status: 'SENT', provider_message_id: 'msg-123' });
  });

  it('skips notifications that are already SENT', async () => {
    const row: NotificationRow = {
      id: 'notif-2',
      user_id: 'user-1',
      channel: 'EMAIL',
      event_type: 'PASSWORD_RESET',
      recipient: 'patient@hms.local',
      subject: 'Reset password',
      body: 'Reset link',
      status: 'SENT',
      attempts: 1,
      max_attempts: 5,
    };

    const { db, updates } = createMockDb(row);
    const transport: NotificationTransport = {
      send: vi.fn(),
    };

    const outcome = await processNotificationById('notif-2', db, transport);
    expect(outcome).toBe('SKIPPED');
    expect(transport.send).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('records failure and schedules retry when transport throws', async () => {
    const row: NotificationRow = {
      id: 'notif-3',
      user_id: 'user-1',
      channel: 'EMAIL',
      event_type: 'PASSWORD_RESET',
      recipient: 'patient@hms.local',
      subject: 'Reset password',
      body: 'Reset link',
      status: 'PENDING',
      attempts: 0,
      max_attempts: 5,
    };

    const { db, updates } = createMockDb(row);
    const transport: NotificationTransport = {
      send: vi.fn().mockRejectedValue(new Error('SMTP timeout')),
    };

    await expect(processNotificationById('notif-3', db, transport)).rejects.toThrow('SMTP timeout');
    expect(updates[1]).toMatchObject({ status: 'FAILED', last_error: 'SMTP timeout' });
  });
});
