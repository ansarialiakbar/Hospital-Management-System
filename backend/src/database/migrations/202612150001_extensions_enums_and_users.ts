import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await knex.raw('CREATE EXTENSION IF NOT EXISTS citext');
  await knex.raw('CREATE EXTENSION IF NOT EXISTS btree_gist');

  await knex.raw(`
    CREATE OR REPLACE FUNCTION set_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `);

  await knex.raw(`CREATE TYPE user_role AS ENUM ('PATIENT', 'DOCTOR', 'ADMIN')`);
  await knex.raw(`CREATE TYPE doctor_approval_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')`);
  await knex.raw(`CREATE TYPE availability_type AS ENUM ('WEEKLY_RECURRING', 'EXTRA_HOURS', 'BLOCKED_DATE', 'HOLIDAY')`);
  await knex.raw(`CREATE TYPE slot_status AS ENUM ('AVAILABLE', 'HELD', 'BOOKED', 'BLOCKED', 'CANCELLED')`);
  await knex.raw(`
    CREATE TYPE appointment_status AS ENUM (
      'PENDING_PAYMENT',
      'CONFIRMED',
      'ARRIVED',
      'IN_CONSULTATION',
      'COMPLETED',
      'CANCELLED_BY_PATIENT',
      'CANCELLED_BY_DOCTOR',
      'NO_SHOW',
      'EXPIRED',
      'RESCHEDULED'
    )
  `);
  await knex.raw(`
    CREATE TYPE payment_status AS ENUM (
      'CREATED',
      'AUTHORIZED',
      'CAPTURED',
      'FAILED',
      'REFUND_PENDING',
      'PARTIALLY_REFUNDED',
      'REFUNDED'
    )
  `);
  await knex.raw(`CREATE TYPE refund_status AS ENUM ('INITIATED', 'PROCESSED', 'FAILED')`);
  await knex.raw(`CREATE TYPE webhook_processing_status AS ENUM ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')`);
  await knex.raw(`CREATE TYPE notification_channel AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP')`);
  await knex.raw(`CREATE TYPE notification_status AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'READ')`);

  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.specificType('email', 'CITEXT').notNullable().unique();
    table.string('phone', 20).nullable();
    table.text('password_hash').notNullable();
    table.specificType('role', 'user_role').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('email_verified_at', { useTz: true }).nullable();
    table.timestamp('last_login_at', { useTz: true }).nullable();
    table.timestamp('deleted_at', { useTz: true }).nullable();
    table.timestamps(true, true);
    table.index(['role', 'is_active'], 'idx_users_role_active');
  });

  await knex.raw(`
    CREATE UNIQUE INDEX uq_users_phone_not_null
    ON users (phone)
    WHERE phone IS NOT NULL
  `);

  await knex.raw(`
    CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('auth_sessions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.string('refresh_token_hash', 128).notNullable().unique();
    table.string('ip_address', 64).nullable();
    table.text('user_agent').nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table.timestamps(true, true);
    table.index(['user_id', 'revoked_at'], 'idx_auth_sessions_user');
  });

  await knex.raw(`
    CREATE TRIGGER trg_auth_sessions_updated_at
    BEFORE UPDATE ON auth_sessions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('password_reset_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.string('token_hash', 128).notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('used_at', { useTz: true }).nullable();
    table.timestamps(true, true);
    table.index(['user_id', 'expires_at'], 'idx_password_reset_user');
  });

  await knex.raw(`
    CREATE TRIGGER trg_password_reset_tokens_updated_at
    BEFORE UPDATE ON password_reset_tokens
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('patients', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().unique().references('id').inTable('users').onDelete('RESTRICT');
    table.string('full_name', 150).notNullable();
    table.date('date_of_birth').nullable();
    table.string('gender', 20).nullable();
    table.string('blood_group', 10).nullable();
    table.string('emergency_contact_name', 150).nullable();
    table.string('emergency_contact_phone', 20).nullable();
    table.string('address_line', 255).nullable();
    table.string('city', 100).nullable();
    table.string('state', 100).nullable();
    table.string('postal_code', 20).nullable();
    table.string('preferred_language', 30).notNullable().defaultTo('en');
    table.timestamps(true, true);
    table.index(['city'], 'idx_patients_city');
  });

  await knex.raw(`
    CREATE TRIGGER trg_patients_updated_at
    BEFORE UPDATE ON patients
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('patients');
  await knex.schema.dropTableIfExists('password_reset_tokens');
  await knex.schema.dropTableIfExists('auth_sessions');
  await knex.schema.dropTableIfExists('users');

  await knex.raw('DROP TYPE IF EXISTS notification_status');
  await knex.raw('DROP TYPE IF EXISTS notification_channel');
  await knex.raw('DROP TYPE IF EXISTS webhook_processing_status');
  await knex.raw('DROP TYPE IF EXISTS refund_status');
  await knex.raw('DROP TYPE IF EXISTS payment_status');
  await knex.raw('DROP TYPE IF EXISTS appointment_status');
  await knex.raw('DROP TYPE IF EXISTS slot_status');
  await knex.raw('DROP TYPE IF EXISTS availability_type');
  await knex.raw('DROP TYPE IF EXISTS doctor_approval_status');
  await knex.raw('DROP TYPE IF EXISTS user_role');
  await knex.raw('DROP FUNCTION IF EXISTS set_updated_at()');
}
