import type { Knex } from 'knex';
import { db } from '../../config/db';

export interface AuthSessionRecord {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface PasswordResetTokenRecord {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date;
  used_at: Date | null;
}

export class AuthRepository {
  async createSession(
    input: {
      id: string;
      userId: string;
      refreshTokenHash: string;
      ipAddress: string | null;
      userAgent: string | null;
      expiresAt: Date;
    },
    trx: Knex | Knex.Transaction = db,
  ): Promise<void> {
    await trx('auth_sessions').insert({
      id: input.id,
      user_id: input.userId,
      refresh_token_hash: input.refreshTokenHash,
      ip_address: input.ipAddress,
      user_agent: input.userAgent,
      expires_at: input.expiresAt,
    });
  }

  async findSessionByTokenHash(
    refreshTokenHash: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<AuthSessionRecord | undefined> {
    return trx<AuthSessionRecord>('auth_sessions')
      .where({ refresh_token_hash: refreshTokenHash })
      .first();
  }

  async revokeSessionById(sessionId: string, trx: Knex | Knex.Transaction = db): Promise<void> {
    await trx('auth_sessions')
      .where({ id: sessionId })
      .whereNull('revoked_at')
      .update({ revoked_at: trx.fn.now() });
  }

  async revokeAllUserSessions(userId: string, trx: Knex | Knex.Transaction = db): Promise<void> {
    await trx('auth_sessions')
      .where({ user_id: userId })
      .whereNull('revoked_at')
      .update({ revoked_at: trx.fn.now() });
  }

  async createPasswordResetToken(
    input: { userId: string; tokenHash: string; expiresAt: Date },
    trx: Knex | Knex.Transaction = db,
  ): Promise<void> {
    await trx('password_reset_tokens').insert({
      user_id: input.userId,
      token_hash: input.tokenHash,
      expires_at: input.expiresAt,
    });
  }

  async findValidPasswordResetToken(
    tokenHash: string,
    trx: Knex | Knex.Transaction = db,
  ): Promise<PasswordResetTokenRecord | undefined> {
    return trx<PasswordResetTokenRecord>('password_reset_tokens')
      .where({ token_hash: tokenHash })
      .whereNull('used_at')
      .andWhere('expires_at', '>', trx.fn.now())
      .forUpdate()
      .first();
  }

  async markPasswordResetTokenUsed(id: string, trx: Knex | Knex.Transaction = db): Promise<void> {
    await trx('password_reset_tokens').where({ id }).update({ used_at: trx.fn.now() });
  }
}

export const authRepository = new AuthRepository();
