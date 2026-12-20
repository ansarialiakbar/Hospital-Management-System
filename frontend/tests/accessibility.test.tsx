import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PortalShell } from '@/components/PortalShell';
import { PublicHeader } from '@/components/PublicHeader';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/patient',
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: { id: 'u1', email: 'pat@hms.local', role: 'PATIENT', isActive: true },
      patientProfile: null,
      doctorProfile: null,
    },
    logout: vi.fn(),
  }),
}));

describe('Stage 9 Accessibility & Responsive Navigation', () => {
  it('provides keyboard skip link, main landmark, mobile sheet trigger, and aria-current in PortalShell', () => {
    render(
      <PortalShell title="Dashboard" subtitle="Summary">
        <div>Content</div>
      </PortalShell>,
    );

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveAttribute('href', '#main-content');

    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(main).toHaveAttribute('tabindex', '-1');

    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument();

    const activeLinks = screen.getAllByRole('link', { name: 'Overview' });
    expect(activeLinks.some((el) => el.getAttribute('aria-current') === 'page')).toBe(true);
  });

  it('provides skip link and mobile menu trigger in PublicHeader', () => {
    render(<PublicHeader />);

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument();
  });
});
