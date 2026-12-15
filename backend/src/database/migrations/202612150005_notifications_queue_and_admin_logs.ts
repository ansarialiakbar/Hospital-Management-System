import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('notifications', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.uuid('appointment_id').nullable().references('id').inTable('appointments').onDelete('SET NULL');
    table.specificType('channel', 'notification_channel').notNullable();
    table.string('event_type', 80).notNullable();
    table.string('recipient', 200).notNullable();
    table.string('subject', 255).nullable();
    table.text('body').notNullable();
    table.jsonb('payload').notNullable().defaultTo('{}');
    table.specificType('status', 'notification_status').notNullable().defaultTo('PENDING');
    table.smallint('attempts').notNullable().defaultTo(0);
    table.smallint('max_attempts').notNullable().defaultTo(5);
    table.timestamp('next_retry_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.string('provider_message_id', 150).nullable();
    table.text('last_error').nullable();
    table.timestamp('sent_at', { useTz: true }).nullable();
    table.timestamp('read_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['user_id', 'channel', 'read_at', 'created_at'], 'idx_notifications_user_inbox');
  });

  await knex.raw(`
    CREATE INDEX idx_notifications_pending_retry
    ON notifications (status, next_retry_at)
    WHERE status IN ('PENDING', 'FAILED')
  `);

  await knex.raw(`
    CREATE TRIGGER trg_notifications_updated_at
    BEFORE UPDATE ON notifications
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('doctor_queue_states', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('CASCADE');
    table.date('queue_date').notNullable();
    table.boolean('is_paused').notNullable().defaultTo(false);
    table.smallint('estimated_consultation_mins').notNullable().defaultTo(15);
    table.smallint('delay_mins').notNullable().defaultTo(0);
    table.text('pause_reason').nullable();
    table.uuid('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamps(true, true);
    table.unique(['doctor_id', 'queue_date'], { indexName: 'uq_doctor_queue_state_date' });
  });

  await knex.raw(`
    CREATE TRIGGER trg_doctor_queue_states_updated_at
    BEFORE UPDATE ON doctor_queue_states
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('reported_issues', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('reported_by').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.uuid('appointment_id').nullable().references('id').inTable('appointments').onDelete('SET NULL');
    table.string('category', 80).notNullable();
    table.string('subject', 200).notNullable();
    table.text('description').notNullable();
    table.string('status', 30).notNullable().defaultTo('OPEN');
    table.text('resolution_notes').nullable();
    table.uuid('resolved_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('resolved_at', { useTz: true }).nullable();
    table.timestamps(true, true);
    table.index(['status', 'created_at'], 'idx_reported_issues_status');
  });

  await knex.raw(`
    CREATE TRIGGER trg_reported_issues_updated_at
    BEFORE UPDATE ON reported_issues
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('audit_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('actor_user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.string('action', 120).notNullable();
    table.string('entity_type', 80).notNullable();
    table.uuid('entity_id').nullable();
    table.jsonb('metadata').notNullable().defaultTo('{}');
    table.string('ip_address', 64).nullable();
    table.timestamps(true, true);
    table.index(['actor_user_id', 'created_at'], 'idx_audit_logs_actor');
    table.index(['entity_type', 'entity_id'], 'idx_audit_logs_entity');
  });

  await knex.raw(`
    CREATE TRIGGER trg_audit_logs_updated_at
    BEFORE UPDATE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('audit_logs');
  await knex.schema.dropTableIfExists('reported_issues');
  await knex.schema.dropTableIfExists('doctor_queue_states');
  await knex.schema.dropTableIfExists('notifications');
}
