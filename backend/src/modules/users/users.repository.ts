import type { Knex } from 'knex';
import type { AuthUser, UserRole } from '@hms/shared';
import { db } from '../../config/db';

export interface UserRecord {
  id: string;
  email: string;
  phone: string | null;
  password_hash: string;
  role: UserRole;
  is_active: boolean;
  email_verified_at: Date | null;
  last_login_at: Date | null;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export function mapUserToDto(row: UserRecord): AuthUser {
  return {
    id: row.id,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
    emailVerifiedAt: row.email_verified_at ? new Date(row.email_verified_at).toISOString() : null,
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
  };
}

export class UsersRepository {
  async findByEmail(email: string, trx: Knex | Knex.Transaction = db): Promise<UserRecord | undefined> {
    return trx<UserRecord>('users').where({ email }).whereNull('deleted_at').first();
  }

  async findByPhone(phone: string, trx: Knex | Knex.Transaction = db): Promise<UserRecord | undefined> {
    return trx<UserRecord>('users').where({ phone }).whereNull('deleted_at').first();
  }

  async findById(id: string, trx: Knex | Knex.Transaction = db): Promise<UserRecord | undefined> {
    return trx<UserRecord>('users').where({ id }).whereNull('deleted_at').first();
  }

  async create(
    input: { email: string; phone?: string | null; passwordHash: string; role: UserRole },
    trx: Knex | Knex.Transaction = db,
  ): Promise<UserRecord> {
    const [created] = await trx<UserRecord>('users')
      .insert({
        email: input.email,
        phone: input.phone ?? null,
        password_hash: input.passwordHash,
        role: input.role,
        is_active: true,
      })
      .returning('*');

    if (!created) {
      throw new Error('Failed to insert user record');
    }
    return created;
  }

  async updateLastLogin(userId: string, trx: Knex | Knex.Transaction = db): Promise<void> {
    await trx('users').where({ id: userId }).update({ last_login_at: trx.fn.now() });
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<void> {
    await trx('users').where({ id: userId }).update({ password_hash: passwordHash });
  }
}

export const usersRepository = new UsersRepository();
