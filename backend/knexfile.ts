import path from 'node:path';
import dotenv from 'dotenv';
import type { Knex } from 'knex';

dotenv.config({ path: path.resolve(__dirname, '.env') });

const isCompiledJs = path.extname(__filename) === '.js';
const migrationExtension = isCompiledJs ? 'js' : 'ts';

function buildProductionConnection(): Knex.Config['connection'] {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return undefined;
  if (process.env.DATABASE_SSL === 'true') {
    return {
      connectionString,
      ssl: {
        rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false',
      },
    };
  }
  return connectionString;
}

const config: Record<string, Knex.Config> = {
  development: {
    client: 'pg',
    connection:
      process.env.DATABASE_URL ?? 'postgresql://hms_user:hms_dev_password@localhost:5432/hms_dev',
    pool: { min: 2, max: 15 },
    migrations: {
      directory: path.resolve(__dirname, 'src/database/migrations'),
      extension: migrationExtension,
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.resolve(__dirname, 'src/database/seeds'),
      extension: migrationExtension,
    },
  },
  test: {
    client: 'pg',
    connection:
      process.env.TEST_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgresql://hms_user:hms_dev_password@localhost:5432/hms_test',
    pool: { min: 1, max: 10 },
    migrations: {
      directory: path.resolve(__dirname, 'src/database/migrations'),
      extension: migrationExtension,
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.resolve(__dirname, 'src/database/seeds'),
      extension: migrationExtension,
    },
  },
  production: {
    client: 'pg',
    connection: buildProductionConnection(),
    pool: { min: 2, max: 20 },
    migrations: {
      directory: path.resolve(__dirname, 'src/database/migrations'),
      extension: migrationExtension,
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.resolve(__dirname, 'src/database/seeds'),
      extension: migrationExtension,
    },
  },
};

export default config;
