'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { UserRole } from '@hms/shared';
import { getDashboardPathForRole, useAuth } from '@/hooks/useAuth';

interface AuthGuardProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export function AuthGuard({ allowedRoles, children }: AuthGuardProps) {
  const router = useRouter();
  const { session, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!allowedRoles.includes(session.user.role)) {
      router.replace(getDashboardPathForRole(session.user.role));
    }
  }, [allowedRoles, isLoading, router, session]);

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[60vh] items-center justify-center px-4"
      >
        <div className="rounded-xl border border-border bg-card px-6 py-4 text-sm text-muted-foreground shadow-card">
          Verifying session...
        </div>
      </div>
    );
  }

  if (!session || !allowedRoles.includes(session.user.role)) {
    return null;
  }

  return <>{children}</>;
}
