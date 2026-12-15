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
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600 shadow-sm">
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
