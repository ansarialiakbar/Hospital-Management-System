'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

const PATIENT_NAV = [
  { href: '/patient', label: 'Overview' },
  { href: '/patient/appointments', label: 'Appointments' },
  { href: '/patient/queue', label: 'Live Queue' },
  { href: '/patient/payments', label: 'Payments & Receipts' },
  { href: '/patient/notifications', label: 'Notifications' },
  { href: '/patient/profile', label: 'Profile' },
];

const DOCTOR_NAV = [
  { href: '/doctor', label: 'Overview' },
  { href: '/doctor/queue', label: 'Live Queue' },
  { href: '/doctor/profile', label: 'Edit Profile' },
  { href: '/doctor/availability', label: 'Availability' },
  { href: '/doctor/appointments', label: 'Appointments' },
  { href: '/doctor/notifications', label: 'Notifications' },
  { href: '/doctor/preview', label: 'Profile Preview' },
];

export function PortalShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const roleNav =
    session?.user.role === 'PATIENT'
      ? PATIENT_NAV
      : session?.user.role === 'DOCTOR'
        ? DOCTOR_NAV
        : [];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-6">
            <Link href="/" className="text-lg font-bold tracking-tight text-teal-700">
              HMS Health
            </Link>
            <nav className="hidden items-center gap-4 text-sm font-medium text-slate-600 md:flex">
              <Link href="/doctors" className="hover:text-teal-700">
                Find Doctors
              </Link>
              {roleNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={
                      active
                        ? 'rounded-md bg-teal-50 px-2.5 py-1 text-teal-800'
                        : 'hover:text-teal-700'
                    }
                  >
                    {item.label}
                  </Link>
                );
              })}
              {session?.user.role === 'ADMIN' && (
                <Link href="/admin" className="text-teal-700">
                  Admin Console
                </Link>
              )}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            {session && (
              <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 lg:inline">
                {session.user.email} · {session.user.role}
              </span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>

        {roleNav.length > 0 && (
          <nav className="flex gap-2 overflow-x-auto border-t border-slate-100 px-4 py-2 text-xs font-medium md:hidden">
            {roleNav.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-full px-3 py-1.5 ${
                    active ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
          </div>
          {actions && <div className="flex items-center gap-3">{actions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}
