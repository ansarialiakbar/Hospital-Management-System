import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('doctor_availability', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('CASCADE');
    table.specificType('schedule_type', 'availability_type').notNullable();
    table.smallint('day_of_week').nullable();
    table.date('specific_date').nullable();
    table.time('start_time').nullable();
    table.time('end_time').nullable();
    table.time('break_start_time').nullable();
    table.time('break_end_time').nullable();
    table.smallint('slot_duration_mins').nullable();
    table.smallint('max_appointments').nullable();
    table.date('effective_from').nullable();
    table.date('effective_until').nullable();
    table.text('reason').nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);

    table.index(['doctor_id', 'schedule_type', 'is_active'], 'idx_doctor_avail_lookup');
    table.index(['doctor_id', 'specific_date'], 'idx_doctor_avail_date');
  });

  await knex.raw(`
    ALTER TABLE doctor_availability
    ADD CONSTRAINT chk_avail_day_of_week CHECK (day_of_week IS NULL OR day_of_week BETWEEN 0 AND 6),
    ADD CONSTRAINT chk_avail_weekly_vs_date CHECK (
      (schedule_type = 'WEEKLY_RECURRING' AND day_of_week IS NOT NULL AND specific_date IS NULL)
      OR (schedule_type <> 'WEEKLY_RECURRING' AND specific_date IS NOT NULL)
    ),
    ADD CONSTRAINT chk_avail_times CHECK (
      (schedule_type IN ('BLOCKED_DATE', 'HOLIDAY') AND start_time IS NULL AND end_time IS NULL)
      OR (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
    ),
    ADD CONSTRAINT chk_avail_break CHECK (
      (break_start_time IS NULL AND break_end_time IS NULL)
      OR (break_start_time IS NOT NULL AND break_end_time IS NOT NULL AND break_end_time > break_start_time AND break_start_time >= start_time AND break_end_time <= end_time)
    ),
    ADD CONSTRAINT chk_avail_slot_duration CHECK (slot_duration_mins IS NULL OR slot_duration_mins BETWEEN 5 AND 180),
    ADD CONSTRAINT chk_avail_max_appts CHECK (max_appointments IS NULL OR max_appointments > 0)
  `);

  await knex.raw(`
    CREATE TRIGGER trg_doctor_availability_updated_at
    BEFORE UPDATE ON doctor_availability
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('appointment_slots', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('CASCADE');
    table.uuid('availability_id').nullable().references('id').inTable('doctor_availability').onDelete('SET NULL');
    table.date('slot_date').notNullable();
    table.timestamp('start_time_utc', { useTz: true }).notNullable();
    table.timestamp('end_time_utc', { useTz: true }).notNullable();
    table.specificType('status', 'slot_status').notNullable().defaultTo('AVAILABLE');
    table.timestamp('held_until', { useTz: true }).nullable();
    table.uuid('held_by_patient_id').nullable().references('id').inTable('patients').onDelete('SET NULL');
    table.integer('version').notNullable().defaultTo(0);
    table.timestamps(true, true);

    table.unique(['doctor_id', 'start_time_utc'], { indexName: 'uq_slots_doctor_start_time' });
    table.index(['doctor_id', 'slot_date', 'status'], 'idx_slots_doctor_date_status');
  });

  await knex.raw(`
    ALTER TABLE appointment_slots
    ADD CONSTRAINT chk_slots_end_after_start CHECK (end_time_utc > start_time_utc)
  `);

  await knex.raw(`
    CREATE INDEX idx_slots_held_expiry
    ON appointment_slots (held_until)
    WHERE status = 'HELD'
  `);

  await knex.raw(`
    CREATE TRIGGER trg_appointment_slots_updated_at
    BEFORE UPDATE ON appointment_slots
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('appointment_slots');
  await knex.schema.dropTableIfExists('doctor_availability');
}
