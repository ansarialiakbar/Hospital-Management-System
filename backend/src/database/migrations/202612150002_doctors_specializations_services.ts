import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('clinics', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 180).notNullable();
    table.text('address').notNullable();
    table.string('city', 100).notNullable();
    table.string('state', 100).notNullable();
    table.string('postal_code', 20).nullable();
    table.string('phone', 20).nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);
    table.unique(['name', 'city'], { indexName: 'uq_clinics_name_city' });
  });

  await knex.raw(`
    CREATE TRIGGER trg_clinics_updated_at
    BEFORE UPDATE ON clinics
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('specializations', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 120).notNullable().unique();
    table.string('slug', 140).notNullable().unique();
    table.text('description').nullable();
    table.string('icon', 80).nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);
  });

  await knex.raw(`
    CREATE TRIGGER trg_specializations_updated_at
    BEFORE UPDATE ON specializations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('services_catalog', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 150).notNullable().unique();
    table.text('description').nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);
  });

  await knex.raw(`
    CREATE TRIGGER trg_services_catalog_updated_at
    BEFORE UPDATE ON services_catalog
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('doctors', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().unique().references('id').inTable('users').onDelete('RESTRICT');
    table.string('slug', 180).notNullable().unique();
    table.string('full_name', 150).notNullable();
    table.text('profile_photo_url').nullable();
    table.string('registration_number', 100).notNullable().unique();
    table.text('bio').nullable();
    table.specificType('expertise', 'TEXT[]').notNullable().defaultTo('{}');
    table.smallint('experience_years').notNullable().defaultTo(0);
    table.integer('consultation_fee_paise').notNullable().defaultTo(0);
    table.smallint('consultation_duration_mins').notNullable().defaultTo(15);
    table.specificType('languages_spoken', 'TEXT[]').notNullable().defaultTo('{"English"}');
    table.uuid('clinic_id').nullable().references('id').inTable('clinics').onDelete('SET NULL');
    table.string('clinic_name', 180).notNullable();
    table.text('clinic_address').notNullable();
    table.string('city', 100).notNullable();
    table.string('state', 100).notNullable();
    table.string('postal_code', 20).nullable();
    table.string('timezone', 64).notNullable().defaultTo('Asia/Kolkata');
    table.specificType('approval_status', 'doctor_approval_status').notNullable().defaultTo('PENDING');
    table.uuid('approved_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('approved_at', { useTz: true }).nullable();
    table.text('rejection_reason').nullable();
    table.boolean('is_accepting_bookings').notNullable().defaultTo(true);
    table.timestamps(true, true);

    table.index(['approval_status', 'is_accepting_bookings', 'city'], 'idx_doctors_discovery');
    table.index(['consultation_fee_paise'], 'idx_doctors_fee');
  });

  await knex.raw(`
    ALTER TABLE doctors
    ADD CONSTRAINT chk_doctors_experience_nonneg CHECK (experience_years >= 0),
    ADD CONSTRAINT chk_doctors_fee_nonneg CHECK (consultation_fee_paise >= 0),
    ADD CONSTRAINT chk_doctors_duration_range CHECK (consultation_duration_mins BETWEEN 5 AND 180)
  `);

  await knex.raw(`
    CREATE TRIGGER trg_doctors_updated_at
    BEFORE UPDATE ON doctors
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('doctor_qualifications', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('CASCADE');
    table.string('degree', 120).notNullable();
    table.string('institution', 200).notNullable();
    table.smallint('year_completed').nullable();
    table.timestamps(true, true);
    table.unique(['doctor_id', 'degree', 'institution', 'year_completed'], {
      indexName: 'uq_doctor_qualification_entry',
    });
    table.index(['doctor_id'], 'idx_doctor_qualifications_doctor');
  });

  await knex.raw(`
    ALTER TABLE doctor_qualifications
    ADD CONSTRAINT chk_doctor_qual_year CHECK (year_completed IS NULL OR year_completed BETWEEN 1950 AND 2100)
  `);

  await knex.raw(`
    CREATE TRIGGER trg_doctor_qualifications_updated_at
    BEFORE UPDATE ON doctor_qualifications
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('doctor_specializations', (table) => {
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('CASCADE');
    table.uuid('specialization_id').notNullable().references('id').inTable('specializations').onDelete('RESTRICT');
    table.boolean('is_primary').notNullable().defaultTo(false);
    table.timestamps(true, true);
    table.primary(['doctor_id', 'specialization_id']);
  });

  await knex.raw(`
    CREATE UNIQUE INDEX uq_doctor_primary_specialization
    ON doctor_specializations (doctor_id)
    WHERE is_primary = true
  `);

  await knex.raw(`
    CREATE TRIGGER trg_doctor_specializations_updated_at
    BEFORE UPDATE ON doctor_specializations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('doctor_services', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('doctor_id').notNullable().references('id').inTable('doctors').onDelete('CASCADE');
    table.uuid('catalog_service_id').nullable().references('id').inTable('services_catalog').onDelete('SET NULL');
    table.string('name', 150).notNullable();
    table.text('description').nullable();
    table.smallint('duration_mins').nullable();
    table.integer('fee_paise').nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);
    table.unique(['doctor_id', 'name'], { indexName: 'uq_doctor_service_name' });
    table.index(['doctor_id', 'is_active'], 'idx_doctor_services_active');
  });

  await knex.raw(`
    ALTER TABLE doctor_services
    ADD CONSTRAINT chk_doctor_services_duration CHECK (duration_mins IS NULL OR duration_mins > 0),
    ADD CONSTRAINT chk_doctor_services_fee CHECK (fee_paise IS NULL OR fee_paise >= 0)
  `);

  await knex.raw(`
    CREATE TRIGGER trg_doctor_services_updated_at
    BEFORE UPDATE ON doctor_services
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('doctor_services');
  await knex.schema.dropTableIfExists('doctor_specializations');
  await knex.schema.dropTableIfExists('doctor_qualifications');
  await knex.schema.dropTableIfExists('doctors');
  await knex.schema.dropTableIfExists('services_catalog');
  await knex.schema.dropTableIfExists('specializations');
  await knex.schema.dropTableIfExists('clinics');
}
