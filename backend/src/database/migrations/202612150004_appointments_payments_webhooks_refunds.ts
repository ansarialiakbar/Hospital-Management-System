import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('appointments', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('booking_reference', 24).notNullable().unique();
    table.uuid('patient_id').notNullable().references('id').inTable('patients').onDelete('RESTRICT');
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('RESTRICT');
    table.uuid('slot_id').notNullable().references('id').inTable('appointment_slots').onDelete('RESTRICT');
    table.uuid('service_id').nullable().references('id').inTable('doctor_services').onDelete('SET NULL');
    table.date('appointment_date').notNullable();
    table.timestamp('scheduled_start_utc', { useTz: true }).notNullable();
    table.timestamp('scheduled_end_utc', { useTz: true }).notNullable();
    table.specificType('status', 'appointment_status').notNullable().defaultTo('PENDING_PAYMENT');
    table.integer('queue_number').nullable();
    table.smallint('estimated_duration_mins').notNullable();
    table.integer('consultation_fee_paise').notNullable();
    table.string('reason_for_visit', 500).nullable();
    table.text('cancellation_reason').nullable();
    table.uuid('cancelled_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('cancelled_at', { useTz: true }).nullable();
    table.uuid('rescheduled_from_id').nullable().references('id').inTable('appointments').onDelete('SET NULL');
    table.timestamp('reservation_expires_at', { useTz: true }).nullable();
    table.timestamp('checked_in_at', { useTz: true }).nullable();
    table.timestamp('started_at', { useTz: true }).nullable();
    table.timestamp('completed_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['patient_id', 'scheduled_start_utc'], 'idx_appointments_patient_time');
    table.index(['doctor_id', 'appointment_date', 'status'], 'idx_appointments_doctor_date_status');
    table.index(['status', 'reservation_expires_at'], 'idx_appointments_expiry');
  });

  await knex.raw(`
    ALTER TABLE appointments
    ADD CONSTRAINT chk_appointments_fee_nonneg CHECK (consultation_fee_paise >= 0),
    ADD CONSTRAINT chk_appointments_queue_pos CHECK (queue_number IS NULL OR queue_number > 0)
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX uq_appointments_active_slot
    ON appointments (slot_id)
    WHERE status IN ('PENDING_PAYMENT', 'CONFIRMED', 'ARRIVED', 'IN_CONSULTATION', 'COMPLETED')
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX uq_appointments_queue_number
    ON appointments (doctor_id, appointment_date, queue_number)
    WHERE queue_number IS NOT NULL
  `);

  await knex.raw(`
    CREATE TRIGGER trg_appointments_updated_at
    BEFORE UPDATE ON appointments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('appointment_status_history', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('appointment_id').notNullable().references('id').inTable('appointments').onDelete('CASCADE');
    table.specificType('from_status', 'appointment_status').nullable();
    table.specificType('to_status', 'appointment_status').notNullable();
    table.uuid('changed_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.text('reason').nullable();
    table.jsonb('metadata').notNullable().defaultTo('{}');
    table.timestamps(true, true);
    table.index(['appointment_id', 'created_at'], 'idx_appt_history_appt');
  });

  await knex.raw(`
    CREATE TRIGGER trg_appointment_status_history_updated_at
    BEFORE UPDATE ON appointment_status_history
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('payments', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('appointment_id').notNullable().references('id').inTable('appointments').onDelete('RESTRICT');
    table.uuid('patient_id').notNullable().references('id').inTable('patients').onDelete('RESTRICT');
    table.string('razorpay_order_id', 64).notNullable().unique();
    table.string('razorpay_payment_id', 64).nullable().unique();
    table.string('razorpay_signature', 256).nullable();
    table.integer('amount_paise').notNullable();
    table.string('currency', 3).notNullable().defaultTo('INR');
    table.specificType('status', 'payment_status').notNullable().defaultTo('CREATED');
    table.string('method', 50).nullable();
    table.string('receipt_number', 64).nullable().unique();
    table.string('failure_code', 80).nullable();
    table.text('failure_description').nullable();
    table.timestamp('captured_at', { useTz: true }).nullable();
    table.timestamp('last_reconciled_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['patient_id', 'created_at'], 'idx_payments_patient');
    table.index(['status', 'created_at'], 'idx_payments_status');
  });

  await knex.raw(`
    ALTER TABLE payments
    ADD CONSTRAINT chk_payments_amount_pos CHECK (amount_paise > 0)
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX uq_payments_active_per_appointment
    ON payments (appointment_id)
    WHERE status IN ('CREATED', 'AUTHORIZED', 'CAPTURED')
  `);

  await knex.raw(`
    CREATE TRIGGER trg_payments_updated_at
    BEFORE UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('payment_webhook_events', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('razorpay_event_id', 100).notNullable().unique();
    table.string('event_type', 80).notNullable();
    table.string('razorpay_order_id', 64).nullable();
    table.string('razorpay_payment_id', 64).nullable();
    table.jsonb('payload').notNullable();
    table.boolean('signature_valid').notNullable();
    table.specificType('processing_status', 'webhook_processing_status').notNullable().defaultTo('RECEIVED');
    table.text('error_message').nullable();
    table.timestamp('received_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('processed_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['razorpay_order_id'], 'idx_webhooks_order_id');
    table.index(['razorpay_payment_id'], 'idx_webhooks_payment_id');
    table.index(['processing_status', 'received_at'], 'idx_webhooks_status');
  });

  await knex.raw(`
    CREATE TRIGGER trg_payment_webhook_events_updated_at
    BEFORE UPDATE ON payment_webhook_events
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('refunds', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('payment_id').notNullable().references('id').inTable('payments').onDelete('RESTRICT');
    table.uuid('appointment_id').notNullable().references('id').inTable('appointments').onDelete('RESTRICT');
    table.string('razorpay_refund_id', 64).nullable().unique();
    table.integer('amount_paise').notNullable();
    table.specificType('status', 'refund_status').notNullable().defaultTo('INITIATED');
    table.text('reason').notNullable();
    table.uuid('initiated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('processed_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['payment_id'], 'idx_refunds_payment');
    table.index(['appointment_id'], 'idx_refunds_appointment');
  });

  await knex.raw(`
    ALTER TABLE refunds
    ADD CONSTRAINT chk_refunds_amount_pos CHECK (amount_paise > 0)
  `);

  await knex.raw(`
    CREATE TRIGGER trg_refunds_updated_at
    BEFORE UPDATE ON refunds
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('refunds');
  await knex.schema.dropTableIfExists('payment_webhook_events');
  await knex.schema.dropTableIfExists('payments');
  await knex.schema.dropTableIfExists('appointment_status_history');
  await knex.schema.dropTableIfExists('appointments');
}
