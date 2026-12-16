import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ToastProvider';
import { ApiClientError } from '../src/lib/api-client';
import RegisterPage from '../src/app/(auth)/register/page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams('role=doctor'),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ setSession: vi.fn() }),
  getDashboardPathForRole: () => '/doctor',
}));

describe('Validation Formatting & Toast UX', () => {
  it('formats field-level errors cleanly in ApiClientError', () => {
    const err = new ApiClientError(400, 'VALIDATION_ERROR', 'Validation failed', {
      password: ['Password must include at least one special character'],
    });
    expect(err.getFieldError('password')).toBe(
      'Password must include at least one special character',
    );
    expect(err.getReadableMessage()).toBe(
      'Password: Password must include at least one special character',
    );
  });

  it('shows exact field validation error and toast on weak doctor password', async () => {
    render(
      <ToastProvider>
        <RegisterPage />
      </ToastProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText('Dr. Ananya Sharma'), {
      target: { value: 'Dr. Ali Akbar' },
    });
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'ali@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('+919876543210'), {
      target: { value: '+917567783199' },
    });
    fireEvent.change(screen.getByPlaceholderText('Min 8 chars, e.g. Doctor@123'), {
      target: { value: 'Password1' },
    });
    fireEvent.change(screen.getByPlaceholderText('MCI-123456'), {
      target: { value: 'MCI-123456' },
    });
    fireEvent.change(screen.getByPlaceholderText('City Heart Clinic'), {
      target: { value: 'City Heart' },
    });
    fireEvent.change(screen.getByPlaceholderText('12 MG Road'), {
      target: { value: 'Gola bazar near police station' },
    });
    fireEvent.change(screen.getByPlaceholderText('Bengaluru'), {
      target: { value: 'Gorakhpur' },
    });
    fireEvent.change(screen.getByPlaceholderText('Karnataka'), {
      target: { value: 'Uttar Pradesh' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Register as Doctor/i }));

    expect(
      await screen.findByText('Please check your registration details'),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText('Password must include at least one special character').length,
    ).toBeGreaterThanOrEqual(1);
  });
});
