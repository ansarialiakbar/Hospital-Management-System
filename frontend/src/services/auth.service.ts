import type {
  AuthMeResponse,
  ForgotPasswordInput,
  LoginInput,
  RegisterDoctorInput,
  RegisterPatientInput,
  ResetPasswordInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const authService = {
  registerPatient(input: RegisterPatientInput) {
    return apiFetch<AuthMeResponse>('/auth/register/patient', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  registerDoctor(input: RegisterDoctorInput) {
    return apiFetch<AuthMeResponse>('/auth/register/doctor', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  login(input: LoginInput) {
    return apiFetch<AuthMeResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  logout() {
    return apiFetch<{ message: string }>('/auth/logout', {
      method: 'POST',
      skipAuthRefresh: true,
    });
  },
  forgotPassword(input: ForgotPasswordInput) {
    return apiFetch<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRefresh: true,
    });
  },
  resetPassword(input: ResetPasswordInput) {
    return apiFetch<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRefresh: true,
    });
  },
  getMe() {
    return apiFetch<AuthMeResponse>('/auth/me');
  },
};
