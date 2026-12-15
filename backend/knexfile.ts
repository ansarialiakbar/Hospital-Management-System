import path from 'node:path';
import dotenv from 'dotenv';
import type { Knex } from 'knex';

dotenv.config({ path: path.resolve(__dirname, '.env') });

const config: Record<string, Knex.Config> = {
  development: {
    client: 'pg',
    connection: process.env.DATABASE_URL ?? 'postgresql://hms_user:hms_dev_password@localhost:5432/hms_dev',
    pool: { min: 2, max: 15 },
    migrations: {
      directory: path.resolve(__dirname, 'src/database/migrations'),
      extension: 'ts',
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.resolve(__dirname, 'src/database/seeds'),
      extension: 'ts',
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
      extension: 'ts',
      tableName: 'knex_migrations',
    },
    seeds: {
      directory: path.resolve(__dirname, 'src/database/seeds'),
      extension: 'ts',
    },
  },
  production: {
    client: 'pg',
    connection: process.env.DATABASE_URL,
    pool: { min: 2, max: 20 },
    migrations: {
      directory: path.resolve(__dirname, 'src/database/migrations'),
      extension: 'js',
      tableName: 'knex_migrations',
    },
  },
};

export default config;
