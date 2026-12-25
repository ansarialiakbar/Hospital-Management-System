import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('platform_settings', (table) => {
    table.string('key', 100).primary();
    table.jsonb('value').notNullable().defaultTo('{}');
    table.uuid('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamps(true, true);
  });

  await knex.raw(`
    CREATE TRIGGER trg_platform_settings_updated_at
    BEFORE UPDATE ON platform_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);

  await knex('platform_settings')
    .insert({
      key: 'contact_info',
      value: JSON.stringify({
        phone: null,
        whatsapp: null,
        email: null,
        address: null,
      }),
    })
    .onConflict('key')
    .ignore();
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('platform_settings');
}
