import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/(public)/page';
import ContactPage from '@/app/(public)/contact/page';
import RefundPolicyPage from '@/app/(public)/refund-policy/page';
import { PublicFooter } from '@/components/PublicFooter';
import { AboutSection } from '@/components/public/AboutSection';
import { siteService } from '@/services/site.service';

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

describe('About Us Section & Public Footer', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders AboutSection with healthcare benefits, verifiable workflow info, and Find a Doctor CTA', () => {
    render(<AboutSection />);

    expect(
      screen.getByRole('heading', {
        name: /making outpatient care more accessible/i,
      }),
    ).toBeInTheDocument();

    expect(screen.getByText('Easy online appointment booking')).toBeInTheDocument();
    expect(screen.getByText('Find doctors by specialization and availability')).toBeInTheDocument();
    expect(
      screen.getByText('Reduce unnecessary hospital visits and waiting time'),
    ).toBeInTheDocument();
    expect(screen.getByText('Transparent appointment scheduling')).toBeInTheDocument();
    expect(screen.getByText('Convenient access to appointment details')).toBeInTheDocument();

    const findDoctorCta = screen.getByRole('link', { name: /find a doctor/i });
    expect(findDoctorCta).toHaveAttribute('href', '/doctors');
  });

  it('renders PublicFooter links, copyright, and disclaimer without inventing unconfigured contact info or social links', () => {
    render(<PublicFooter />);

    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'About Us' })).toHaveAttribute('href', '/#about');
    expect(screen.getByRole('link', { name: 'Find Doctors' })).toHaveAttribute('href', '/doctors');
    expect(screen.getByRole('link', { name: 'Book Appointment' })).toHaveAttribute(
      'href',
      '/doctors',
    );
    expect(screen.getAllByRole('link', { name: 'Contact Us' })[0]).toHaveAttribute(
      'href',
      '/contact',
    );

    expect(screen.getByRole('link', { name: 'How It Works' })).toHaveAttribute(
      'href',
      '/#how-it-works',
    );
    expect(screen.getByRole('link', { name: 'My Appointments' })).toHaveAttribute(
      'href',
      '/patient/appointments',
    );
    expect(screen.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Doctor Login' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Doctor Registration' })).toHaveAttribute(
      'href',
      '/register?role=doctor',
    );

    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.getByRole('link', { name: 'Terms & Conditions' })).toHaveAttribute(
      'href',
      '/terms',
    );
    expect(screen.getByRole('link', { name: 'Cancellation & Refund Policy' })).toHaveAttribute(
      'href',
      '/refund-policy',
    );

    const year = String(new Date().getFullYear());
    expect(screen.getByText(new RegExp(`${year}.*HMS Health`, 'i'))).toBeInTheDocument();
    expect(screen.getByText(/does not provide medical advice or emergency care/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Social media')).not.toBeInTheDocument();
  });

  it('renders configured contact details and safe social links when provided in env', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPPORT_EMAIL', 'support@careclinic.test');
    vi.stubEnv('NEXT_PUBLIC_SUPPORT_PHONE', '+91-11-4000-1234');
    vi.stubEnv('NEXT_PUBLIC_SUPPORT_ADDRESS', '22 MG Road, Bengaluru');
    vi.stubEnv('NEXT_PUBLIC_SOCIAL_LINKEDIN', 'https://linkedin.com/company/hms-health');
    vi.stubEnv('NEXT_PUBLIC_SOCIAL_X', 'javascript:alert(1)');

    render(<PublicFooter />);

    expect(screen.getByRole('link', { name: 'support@careclinic.test' })).toHaveAttribute(
      'href',
      'mailto:support@careclinic.test',
    );
    expect(screen.getByRole('link', { name: '+91-11-4000-1234' })).toHaveAttribute(
      'href',
      'tel:+91-11-4000-1234',
    );
    expect(screen.getByText('22 MG Road, Bengaluru')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
      'href',
      'https://linkedin.com/company/hms-health',
    );
    expect(screen.queryByRole('link', { name: 'X' })).not.toBeInTheDocument();
  });

  it('integrates About Us, final CTA, and Footer onto HomePage alongside Contact and Refund pages', () => {
    const { unmount } = render(<HomePage />);
    expect(screen.getByRole('region', { name: /making outpatient care/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /ready to schedule your next clinic consultation/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    unmount();

    const { unmount: unmountContact } = render(<ContactPage />);
    expect(
      screen.getByRole('heading', { name: /how to reach clinic and booking support/i }),
    ).toBeInTheDocument();
    unmountContact();

    render(<RefundPolicyPage />);
    expect(
      screen.getByRole('heading', { name: /cancellation & refund policy/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/24\+ hours before session start/i)).toBeInTheDocument();
  });

  it('renders admin-managed phone, whatsapp, email, and address dynamically in PublicFooter', async () => {
    siteService.clearPublicContactCache();
    vi.spyOn(siteService, 'getPublicContact').mockResolvedValue({
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 11111',
      email: 'care@hmsclinic.in',
      address: '101 Health Plaza, Pune',
    });

    render(<PublicFooter />);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: '+91 98765 43210' })).toHaveAttribute(
        'href',
        'tel:+91 98765 43210',
      );
    });

    expect(screen.getByRole('link', { name: 'WhatsApp: +91 98765 11111' })).toHaveAttribute(
      'href',
      'https://wa.me/919876511111',
    );
    expect(screen.getByRole('link', { name: 'care@hmsclinic.in' })).toHaveAttribute(
      'href',
      'mailto:care@hmsclinic.in',
    );
    expect(screen.getByText('101 Health Plaza, Pune')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
