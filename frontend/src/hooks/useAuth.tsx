'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthMeResponse, UserRole } from '@hms/shared';
import { authService } from '@/services/auth.service';

interface AuthContextValue {
  session: AuthMeResponse | null;
  isLoading: boolean;
  refreshSession: () => Promise<AuthMeResponse | null>;
  setSession: (session: AuthMeResponse | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'PATIENT':
      return '/patient';
    case 'DOCTOR':
      return '/doctor';
    case 'ADMIN':
      return '/admin';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthMeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async (): Promise<AuthMeResponse | null> => {
    try {
      const me = await authService.getMe();
      setSession(me);
      return me;
    } catch {
      setSession(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async () => {
    await authService.logout().catch(() => {});
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, isLoading, refreshSession, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
