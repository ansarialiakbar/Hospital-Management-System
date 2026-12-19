import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_appointments_scheduled_start_desc
    ON appointments (scheduled_start_utc DESC);
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_payments_appointment_status
    ON payments (appointment_id, status);
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_refunds_status_created
    ON refunds (status, created_at DESC);
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_notifications_appt_event
    ON notifications (appointment_id, event_type)
    WHERE appointment_id IS NOT NULL;
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created
    ON audit_logs (entity_type, created_at DESC);
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_audit_logs_entity_created;');
  await knex.raw('DROP INDEX IF EXISTS idx_notifications_appt_event;');
  await knex.raw('DROP INDEX IF EXISTS idx_refunds_status_created;');
  await knex.raw('DROP INDEX IF EXISTS idx_payments_appointment_status;');
  await knex.raw('DROP INDEX IF EXISTS idx_appointments_scheduled_start_desc;');
}
