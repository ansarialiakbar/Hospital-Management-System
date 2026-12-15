import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword, signRefreshToken } from '../../src/utils/crypto';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../src/utils/errors';

const {
  mockFindByEmail,
  mockFindById,
  mockUpdatePasswordHash,
  mockFindSessionByTokenHash,
  mockRevokeAllUserSessions,
  mockFindValidPasswordResetToken,
  mockMarkPasswordResetTokenUsed,
  mockTransaction,
} = vi.hoisted(() => ({
  mockFindByEmail: vi.fn(),
  mockFindById: vi.fn(),
  mockUpdatePasswordHash: vi.fn(),
  mockFindSessionByTokenHash: vi.fn(),
  mockRevokeAllUserSessions: vi.fn(),
  mockFindValidPasswordResetToken: vi.fn(),
  mockMarkPasswordResetTokenUsed: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('../../src/config/db', () => ({
  db: {
    transaction: mockTransaction,
  },
  closeDb: vi.fn(),
}));

vi.mock('../../src/modules/users/users.repository', () => ({
  usersRepository: {
    findByEmail: mockFindByEmail,
    findByPhone: vi.fn(),
    findById: mockFindById,
    create: vi.fn(),
    updateLastLogin: vi.fn(),
    updatePasswordHash: mockUpdatePasswordHash,
  },
  mapUserToDto: vi.fn((u) => u),
}));

vi.mock('../../src/modules/auth/auth.repository', () => ({
  authRepository: {
    createSession: vi.fn(),
    findSessionByTokenHash: mockFindSessionByTokenHash,
    revokeSessionById: vi.fn(),
    revokeAllUserSessions: mockRevokeAllUserSessions,
    createPasswordResetToken: vi.fn(),
    findValidPasswordResetToken: mockFindValidPasswordResetToken,
    markPasswordResetTokenUsed: mockMarkPasswordResetTokenUsed,
  },
}));

vi.mock('../../src/modules/notifications/notifications.queue', () => ({
  dispatchNotificationJob: vi.fn(),
  closeNotificationQueue: vi.fn(),
}));

import { authService } from '../../src/modules/auth/auth.service';

describe('AuthService Critical Security Logic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (cb: (trx: unknown) => Promise<unknown>) => cb({}));
  });

  it('rejects duplicate email registration with ConflictError', async () => {
    mockFindByEmail.mockResolvedValue({ id: 'u1', email: 'dup@hms.local' });

    await expect(
      authService.registerPatient(
        {
          fullName: 'Test User',
          email: 'dup@hms.local',
          password: 'Password@123',
        },
        { ipAddress: null, userAgent: null },
      ),
    ).rejects.toThrow(ConflictError);
  });

  it('blocks login for deactivated accounts even with valid password', async () => {
    const hash = await hashPassword('Password@123');
    mockFindByEmail.mockResolvedValue({
      id: 'u1',
      email: 'inactive@hms.local',
      password_hash: hash,
      role: 'PATIENT',
      is_active: false,
    });

    await expect(
      authService.login(
        { email: 'inactive@hms.local', password: 'Password@123' },
        { ipAddress: null, userAgent: null },
      ),
    ).rejects.toThrow(ForbiddenError);
  });

  it('returns uniform message on forgotPassword when email does not exist', async () => {
    mockFindByEmail.mockResolvedValue(undefined);

    const res = await authService.forgotPassword({ email: 'unknown@hms.local' });
    expect(res.message).toContain('If an account exists');
  });

  it('revokes all user sessions when refresh token reuse is detected', async () => {
    const refreshToken = signRefreshToken({ sub: 'u1', sessionId: 's1' });
    mockFindSessionByTokenHash.mockResolvedValue({
      id: 's1',
      user_id: 'u1',
      revoked_at: new Date(),
      expires_at: new Date(Date.now() + 60_000),
    });

    await expect(
      authService.refresh(refreshToken, { ipAddress: null, userAgent: null }),
    ).rejects.toThrow(UnauthorizedError);
    expect(mockRevokeAllUserSessions).toHaveBeenCalledWith('u1', {});
  });

  it('updates password, marks reset token used, and revokes all sessions on resetPassword', async () => {
    mockFindValidPasswordResetToken.mockResolvedValue({
      id: 'prt-1',
      user_id: 'u1',
    });

    const result = await authService.resetPassword({
      token: 'a'.repeat(32),
      newPassword: 'NewStrongPass@123',
    });

    expect(result.message).toContain('reset successfully');
    expect(mockUpdatePasswordHash).toHaveBeenCalledTimes(1);
    expect(mockMarkPasswordResetTokenUsed).toHaveBeenCalledWith('prt-1', {});
    expect(mockRevokeAllUserSessions).toHaveBeenCalledWith('u1', {});
  });
});
