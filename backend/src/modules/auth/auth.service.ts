import crypto from 'node:crypto';
import type { Knex } from 'knex';
import type {
  AuthMeResponse,
  ForgotPasswordInput,
  LoginInput,
  RegisterDoctorInput,
  RegisterPatientInput,
  ResetPasswordInput,
} from '@hms/shared';
import { db } from '../../config/db';
import { env } from '../../config/env';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signAccessToken,
  signRefreshToken,
  slugifyDoctorName,
  verifyPassword,
  verifyRefreshToken,
} from '../../utils/crypto';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../utils/errors';
import { mapDoctorToDto, doctorsRepository } from '../doctors/doctors.repository';
import { dispatchNotificationJob } from '../notifications/notifications.queue';
import { mapPatientToDto, patientsRepository } from '../patients/patients.repository';
import { mapUserToDto, usersRepository, type UserRecord } from '../users/users.repository';
import { authRepository } from './auth.repository';

export interface RequestMetadata {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  me: AuthMeResponse;
}

export class AuthService {
  private async issueSessionForUser(
    user: UserRecord,
    meta: RequestMetadata,
    trx: Knex | Knex.Transaction,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const sessionId = crypto.randomUUID();
    const accessToken = signAccessToken({
      sub: user.id,
      role: user.role,
      email: user.email,
    });
    const refreshToken = signRefreshToken({
      sub: user.id,
      sessionId,
    });
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000);

    await authRepository.createSession(
      {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: sha256Hex(refreshToken),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt,
      },
      trx,
    );

    return { accessToken, refreshToken };
  }

  async registerPatient(
    input: RegisterPatientInput,
    meta: RequestMetadata,
  ): Promise<AuthSessionResult> {
    return db.transaction(async (trx) => {
      const existingEmail = await usersRepository.findByEmail(input.email, trx);
      if (existingEmail) {
        throw new ConflictError('An account with this email already exists', 'EMAIL_EXISTS');
      }

      if (input.phone) {
        const existingPhone = await usersRepository.findByPhone(input.phone, trx);
        if (existingPhone) {
          throw new ConflictError('An account with this phone number already exists', 'PHONE_EXISTS');
        }
      }

      const passwordHash = await hashPassword(input.password);
      const user = await usersRepository.create(
        {
          email: input.email,
          phone: input.phone ?? null,
          passwordHash,
          role: 'PATIENT',
        },
        trx,
      );

      const patient = await patientsRepository.create(
        {
          userId: user.id,
          fullName: input.fullName,
        },
        trx,
      );

      const tokens = await this.issueSessionForUser(user, meta, trx);

      return {
        ...tokens,
        me: {
          user: mapUserToDto(user),
          patientProfile: mapPatientToDto(patient),
          doctorProfile: null,
        },
      };
    });
  }

  async registerDoctor(
    input: RegisterDoctorInput,
    meta: RequestMetadata,
  ): Promise<AuthSessionResult> {
    return db.transaction(async (trx) => {
      const existingEmail = await usersRepository.findByEmail(input.email, trx);
      if (existingEmail) {
        throw new ConflictError('An account with this email already exists', 'EMAIL_EXISTS');
      }

      const existingPhone = await usersRepository.findByPhone(input.phone, trx);
      if (existingPhone) {
        throw new ConflictError('An account with this phone number already exists', 'PHONE_EXISTS');
      }

      const existingReg = await doctorsRepository.findByRegistrationNumber(input.registrationNumber, trx);
      if (existingReg) {
        throw new ConflictError(
          'A doctor profile with this medical registration number already exists',
          'REGISTRATION_EXISTS',
        );
      }

      const passwordHash = await hashPassword(input.password);
      const user = await usersRepository.create(
        {
          email: input.email,
          phone: input.phone,
          passwordHash,
          role: 'DOCTOR',
        },
        trx,
      );

      const doctor = await doctorsRepository.create(
        {
          userId: user.id,
          slug: slugifyDoctorName(input.fullName),
          fullName: input.fullName,
          registrationNumber: input.registrationNumber,
          clinicName: input.clinicName,
          clinicAddress: input.clinicAddress,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode ?? null,
          consultationFeePaise: input.consultationFeePaise,
          consultationDurationMins: input.consultationDurationMins,
          experienceYears: input.experienceYears,
          bio: input.bio ?? null,
          languagesSpoken: input.languagesSpoken,
          timezone: input.timezone,
        },
        trx,
      );

      const tokens = await this.issueSessionForUser(user, meta, trx);

      return {
        ...tokens,
        me: {
          user: mapUserToDto(user),
          patientProfile: null,
          doctorProfile: mapDoctorToDto(doctor),
        },
      };
    });
  }

  async login(input: LoginInput, meta: RequestMetadata): Promise<AuthSessionResult> {
    const user = await usersRepository.findByEmail(input.email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      throw new ForbiddenError('Your account has been deactivated', 'ACCOUNT_INACTIVE');
    }

    const passwordMatches = await verifyPassword(input.password, user.password_hash);
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const tokens = await db.transaction(async (trx) => {
      await usersRepository.updateLastLogin(user.id, trx);
      return this.issueSessionForUser(user, meta, trx);
    });

    const me = await this.getMe(user.id);
    return { ...tokens, me };
  }

  async refresh(refreshToken: string, meta: RequestMetadata): Promise<AuthSessionResult> {
    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const tokenHash = sha256Hex(refreshToken);

    const result = await db.transaction(async (trx) => {
      const session = await authRepository.findSessionByTokenHash(tokenHash, trx);
      if (!session) {
        throw new UnauthorizedError('Refresh session not found', 'SESSION_NOT_FOUND');
      }

      if (session.revoked_at) {
        // Possible token theft/reuse: revoke every active session for this user
        await authRepository.revokeAllUserSessions(session.user_id, trx);
        throw new UnauthorizedError('Refresh token reuse detected. Please log in again.', 'TOKEN_REUSE');
      }

      if (new Date(session.expires_at).getTime() <= Date.now()) {
        await authRepository.revokeSessionById(session.id, trx);
        throw new UnauthorizedError('Refresh session expired', 'SESSION_EXPIRED');
      }

      const user = await usersRepository.findById(decoded.sub, trx);
      if (!user || !user.is_active) {
        await authRepository.revokeAllUserSessions(session.user_id, trx);
        throw new UnauthorizedError('Account unavailable', 'ACCOUNT_INACTIVE');
      }

      await authRepository.revokeSessionById(session.id, trx);
      const tokens = await this.issueSessionForUser(user, meta, trx);
      return { tokens, userId: user.id };
    });

    const me = await this.getMe(result.userId);
    return { ...result.tokens, me };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const session = await authRepository.findSessionByTokenHash(sha256Hex(refreshToken));
    if (session && !session.revoked_at) {
      await authRepository.revokeSessionById(session.id);
    }
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<{ message: string }> {
    const uniformMessage =
      'If an account exists with that email address, password reset instructions have been sent.';

    const user = await usersRepository.findByEmail(input.email);
    if (!user || !user.is_active) {
      return { message: uniformMessage };
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_EXPIRES_MINUTES * 60 * 1000);
    const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;

    const notificationId = await db.transaction(async (trx) => {
      await authRepository.createPasswordResetToken(
        {
          userId: user.id,
          tokenHash: sha256Hex(rawToken),
          expiresAt,
        },
        trx,
      );

      const [notif] = await trx('notifications')
        .insert({
          user_id: user.id,
          channel: 'EMAIL',
          event_type: 'PASSWORD_RESET',
          recipient: user.email,
          subject: 'Reset your HMS account password',
          body: `Use the following link within ${env.PASSWORD_RESET_EXPIRES_MINUTES} minutes to reset your password: ${resetUrl}`,
          payload: JSON.stringify({ resetUrl, expiresInMinutes: env.PASSWORD_RESET_EXPIRES_MINUTES }),
          status: 'PENDING',
        })
        .returning('id');

      return (notif as { id: string }).id;
    });

    await dispatchNotificationJob(notificationId);
    return { message: uniformMessage };
  }

  async resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
    const tokenHash = sha256Hex(input.token);

    await db.transaction(async (trx) => {
      const tokenRecord = await authRepository.findValidPasswordResetToken(tokenHash, trx);
      if (!tokenRecord) {
        throw new UnauthorizedError('Password reset token is invalid or has expired', 'INVALID_RESET_TOKEN');
      }

      const newHash = await hashPassword(input.newPassword);
      await usersRepository.updatePasswordHash(tokenRecord.user_id, newHash, trx);
      await authRepository.markPasswordResetTokenUsed(tokenRecord.id, trx);
      await authRepository.revokeAllUserSessions(tokenRecord.user_id, trx);
    });

    return { message: 'Password has been reset successfully. Please log in with your new password.' };
  }

  async getMe(userId: string): Promise<AuthMeResponse> {
    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const patient =
      user.role === 'PATIENT' ? await patientsRepository.findByUserId(user.id) : undefined;
    const doctor =
      user.role === 'DOCTOR' ? await doctorsRepository.findByUserId(user.id) : undefined;

    return {
      user: mapUserToDto(user),
      patientProfile: patient ? mapPatientToDto(patient) : null,
      doctorProfile: doctor ? mapDoctorToDto(doctor) : null,
    };
  }
}

export const authService = new AuthService();
