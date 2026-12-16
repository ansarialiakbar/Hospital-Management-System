import knex, { type Knex } from 'knex';
import pg from 'pg';
import knexConfig from '../../knexfile';
import { env } from './env';

// Return PostgreSQL DATE (OID 1082) columns as exact YYYY-MM-DD strings without local-TZ Date shifting
pg.types.setTypeParser(1082, (val: string) => val);

const environment = env.NODE_ENV === 'test' ? 'test' : env.NODE_ENV === 'production' ? 'production' : 'development';

const selectedConfig = knexConfig[environment];
if (!selectedConfig) {
  throw new Error(`Missing Knex configuration for environment: ${environment}`);
}

export const db: Knex = knex(selectedConfig);

export async function closeDb(): Promise<void> {
  await db.destroy();
}
