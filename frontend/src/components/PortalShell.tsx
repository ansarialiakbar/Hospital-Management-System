'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bell,
  CalendarDays,
  ChevronDown,
  Clock,
  CreditCard,
  Eye,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Stethoscope,
  UserCircle2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PATIENT_NAV: NavItem[] = [
  { href: '/patient', label: 'Overview', icon: LayoutDashboard },
  { href: '/patient/appointments', label: 'Appointments', icon: CalendarDays },
  { href: '/patient/queue', label: 'Live Queue', icon: Activity },
  { href: '/patient/payments', label: 'Payments & Receipts', icon: CreditCard },
  { href: '/patient/notifications', label: 'Notifications', icon: Bell },
  { href: '/patient/profile', label: 'Profile', icon: UserCircle2 },
];

const DOCTOR_NAV: NavItem[] = [
  { href: '/doctor', label: 'Overview', icon: LayoutDashboard },
  { href: '/doctor/queue', label: 'Live Queue', icon: Activity },
  { href: '/doctor/profile', label: 'Edit Profile', icon: Stethoscope },
  { href: '/doctor/availability', label: 'Availability', icon: Clock },
  { href: '/doctor/appointments', label: 'Appointments', icon: CalendarDays },
  { href: '/doctor/notifications', label: 'Notifications', icon: Bell },
  { href: '/doctor/preview', label: 'Profile Preview', icon: Eye },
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
  const [mobileOpen, setMobileOpen] = useState(false);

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
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-foreground focus:shadow-elevated"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 md:gap-6">
            {roleNav.length > 0 && (
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="md:hidden"
                    aria-label="Open navigation menu"
                  >
                    <Menu className="h-4 w-4" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="flex flex-col justify-between p-5">
                  <div>
                    <SheetHeader className="border-b border-border pb-4">
                      <SheetTitle className="flex items-center gap-2 text-navy">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                          H
                        </span>
                        <span>HMS Health</span>
                      </SheetTitle>
                      <SheetDescription>
                        {session?.user.email
                          ? `${session.user.email} · ${session.user.role}`
                          : 'Healthcare Portal'}
                      </SheetDescription>
                    </SheetHeader>

                    <nav className="mt-4 flex flex-col gap-1" aria-label="Mobile navigation">
                      <Link
                        href="/doctors"
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <Search className="h-4 w-4" />
                        <span>Find Doctors</span>
                      </Link>
                      {roleNav.map((item) => {
                        const Icon = item.icon;
                        const active = pathname === item.href;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            className={cn(
                              'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                              active
                                ? 'bg-accent text-navy font-semibold'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                            )}
                          >
                            <Icon className={cn('h-4 w-4', active && 'text-primary')} />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                      {session?.user.role === 'ADMIN' && (
                        <Link
                          href="/admin"
                          onClick={() => setMobileOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-primary hover:bg-accent"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>Admin Console</span>
                        </Link>
                      )}
                    </nav>
                  </div>

                  <div className="border-t border-border pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => {
                        setMobileOpen(false);
                        void handleLogout();
                      }}
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign out</span>
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            )}

            <Link
              href="/"
              className="flex items-center gap-2 text-base font-bold tracking-tight text-navy sm:text-lg"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
                H
              </span>
              <span>HMS Health</span>
            </Link>

            <nav className="hidden items-center gap-1 text-sm font-medium md:flex" aria-label="Primary navigation">
              <Link
                href="/doctors"
                className={cn(
                  'rounded-lg px-2.5 py-1.5 transition-colors',
                  pathname?.startsWith('/doctors')
                    ? 'bg-accent font-semibold text-navy'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                Find Doctors
              </Link>
              {roleNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 transition-colors',
                      active
                        ? 'bg-accent font-semibold text-navy'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
              {session?.user.role === 'ADMIN' && (
                <Link
                  href="/admin"
                  className={cn(
                    'rounded-lg px-2.5 py-1.5 transition-colors',
                    pathname === '/admin'
                      ? 'bg-accent font-semibold text-navy'
                      : 'text-primary hover:bg-accent/70',
                  )}
                >
                  Admin Console
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {session && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="hidden max-w-[230px] items-center gap-2 lg:inline-flex"
                  >
                    <UserCircle2 className="h-4 w-4 shrink-0 text-primary" />
                    <span className="truncate text-xs font-medium text-foreground">
                      {session.user.email}
                    </span>
                    <Badge variant="teal" className="px-1.5 py-0 text-[10px]">
                      {session.user.role}
                    </Badge>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="truncate text-xs font-semibold text-navy">
                      {session.user.email}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Signed in as {session.user.role}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {roleNav.slice(0, 2).map((item) => (
                    <DropdownMenuItem key={item.href} onSelect={() => router.push(item.href)}>
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handleLogout()}>
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button type="button" variant="outline" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </Button>
          </div>
        </div>

        {roleNav.length > 0 && (
          <nav
            aria-label="Quick navigation"
            className="flex gap-1.5 overflow-x-auto border-t border-border bg-muted/30 px-4 py-2 text-xs font-medium md:hidden"
          >
            {roleNav.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'whitespace-nowrap rounded-full px-3 py-1.5 transition-colors',
                    active
                      ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                      : 'border border-border bg-card text-muted-foreground',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-7 outline-none sm:px-6">
        <div className="mb-6 flex flex-col gap-4 border-b border-border/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-navy sm:text-[1.65rem]">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}
