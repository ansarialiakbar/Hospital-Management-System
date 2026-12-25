import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('testimonials', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('type', 20).notNullable();
    table.string('patient_display_name', 120).notNullable();
    table.string('title', 200).notNullable();
    table.text('content').nullable();
    table.string('doctor_name', 180).nullable();
    table.text('patient_avatar_url').nullable();
    table.string('video_provider', 40).nullable();
    table.string('video_public_id', 300).nullable();
    table.text('video_secure_url').nullable();
    table.text('video_thumbnail_url').nullable();
    table.decimal('video_duration', 10, 2).nullable();
    table.string('video_format', 30).nullable();
    table.bigInteger('video_size_bytes').nullable();
    table.integer('video_width').nullable();
    table.integer('video_height').nullable();
    table.string('status', 20).notNullable().defaultTo('DRAFT');
    table.boolean('is_featured').notNullable().defaultTo(false);
    table.integer('display_order').notNullable().defaultTo(0);
    table.boolean('consent_confirmed').notNullable().defaultTo(false);
    table.timestamp('published_at', { useTz: true }).nullable();
    table.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.uuid('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamps(true, true);

    table.index(['status', 'is_featured', 'display_order', 'published_at'], 'idx_testimonials_public_list');
    table.index(['type', 'status'], 'idx_testimonials_type_status');
    table.index(['video_public_id'], 'idx_testimonials_video_public_id');
  });

  await knex.raw(`
    ALTER TABLE testimonials
      ADD CONSTRAINT chk_testimonials_type CHECK (type IN ('TEXT', 'VIDEO')),
      ADD CONSTRAINT chk_testimonials_status CHECK (status IN ('DRAFT', 'PUBLISHED'));
  `);

  await knex.raw(`
    CREATE TRIGGER trg_testimonials_updated_at
    BEFORE UPDATE ON testimonials
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex.schema.createTable('testimonial_upload_intents', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('public_id', 300).notNullable().unique();
    table.string('folder', 180).notNullable();
    table.string('original_filename', 255).notNullable();
    table.string('expected_format', 30).notNullable();
    table.bigInteger('expected_size_bytes').notNullable();
    table.string('status', 20).notNullable().defaultTo('SIGNED');
    table.jsonb('verified_metadata').nullable();
    table
      .uuid('testimonial_id')
      .nullable()
      .references('id')
      .inTable('testimonials')
      .onDelete('SET NULL');
    table.uuid('requested_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamps(true, true);

    table.index(['status', 'expires_at'], 'idx_testimonial_upload_intents_status_expires');
  });

  await knex.raw(`
    ALTER TABLE testimonial_upload_intents
      ADD CONSTRAINT chk_testimonial_upload_intents_status
      CHECK (status IN ('SIGNED', 'VERIFIED', 'ATTACHED', 'CLEANED'));
  `);

  await knex.raw(`
    CREATE TRIGGER trg_testimonial_upload_intents_updated_at
    BEFORE UPDATE ON testimonial_upload_intents
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('testimonial_upload_intents');
  await knex.schema.dropTableIfExists('testimonials');
}
