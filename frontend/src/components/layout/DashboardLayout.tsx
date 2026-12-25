'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { DashboardSidebar } from '@/components/layout/DashboardSidebar';
import { getActiveNavLabel, getSidebarSectionsForRole } from '@/config/navigation';
import { useAuth } from '@/hooks/useAuth';

const SIDEBAR_STORAGE_KEY = 'hms.sidebar.collapsed';

export interface DashboardLayoutProps {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function DashboardLayout({ title, subtitle, actions, children }: DashboardLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, logout } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'true') {
        setIsCollapsed(true);
      } else if (saved === null && window.innerWidth >= 768 && window.innerWidth < 1024) {
        // Default tablet viewports to compact icon rail while preserving desktop expanded view
        setIsCollapsed(true);
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, []);

  const handleToggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const sections = getSidebarSectionsForRole(session?.user.role);
  const headerBreadcrumb = getActiveNavLabel(pathname, session?.user.role) ?? 'Dashboard';

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-foreground focus:shadow-elevated"
      >
        Skip to main content
      </a>

      <DashboardSidebar
        sections={sections}
        pathname={pathname}
        session={session}
        isCollapsed={isCollapsed}
        mobileOpen={mobileOpen}
        onMobileOpenChange={setMobileOpen}
        onLogout={() => void handleLogout()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          pageTitle={headerBreadcrumb}
          session={session}
          isSidebarCollapsed={isCollapsed}
          onToggleSidebar={handleToggleCollapse}
          onOpenMobileSidebar={() => setMobileOpen(true)}
          onLogout={() => void handleLogout()}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <div className="mb-6 flex flex-col gap-4 border-b border-border/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-navy sm:text-[1.65rem]">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
