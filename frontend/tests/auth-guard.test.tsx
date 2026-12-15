import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGuard } from '../src/components/AuthGuard';

const replaceMock = vi.fn();
const useAuthMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock('@/hooks/useAuth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/hooks/useAuth')>();
  return {
    ...actual,
    useAuth: () => useAuthMock(),
  };
});

describe('AuthGuard', () => {
  beforeEach(() => {
    replaceMock.mockReset();
  });

  it('redirects unauthenticated users to /login', () => {
    useAuthMock.mockReturnValue({ session: null, isLoading: false });

    render(
      <AuthGuard allowedRoles={['PATIENT']}>
        <div>Secret Patient Data</div>
      </AuthGuard>,
    );

    expect(screen.queryByText('Secret Patient Data')).not.toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledWith('/login');
  });

  it('redirects PATIENT attempting to open ADMIN portal', () => {
    useAuthMock.mockReturnValue({
      session: {
        user: { id: 'u1', email: 'p@hms.local', role: 'PATIENT', isActive: true },
        patientProfile: null,
        doctorProfile: null,
      },
      isLoading: false,
    });

    render(
      <AuthGuard allowedRoles={['ADMIN']}>
        <div>Admin Panel</div>
      </AuthGuard>,
    );

    expect(screen.queryByText('Admin Panel')).not.toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledWith('/patient');
  });

  it('renders protected content for authorized role', () => {
    useAuthMock.mockReturnValue({
      session: {
        user: { id: 'u2', email: 'd@hms.local', role: 'DOCTOR', isActive: true },
        patientProfile: null,
        doctorProfile: null,
      },
      isLoading: false,
    });

    render(
      <AuthGuard allowedRoles={['DOCTOR']}>
        <div>Doctor Portal Content</div>
      </AuthGuard>,
    );

    expect(screen.getByText('Doctor Portal Content')).toBeInTheDocument();
  });
});
