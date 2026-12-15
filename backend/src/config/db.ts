import knex, { type Knex } from 'knex';
import knexConfig from '../../knexfile';
import { env } from './env';

const environment = env.NODE_ENV === 'test' ? 'test' : env.NODE_ENV === 'production' ? 'production' : 'development';

const selectedConfig = knexConfig[environment];
if (!selectedConfig) {
  throw new Error(`Missing Knex configuration for environment: ${environment}`);
}

export const db: Knex = knex(selectedConfig);

export async function closeDb(): Promise<void> {
  await db.destroy();
}
