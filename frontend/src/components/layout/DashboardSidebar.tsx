'use client';

import React from 'react';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import type { AuthMeResponse } from '@hms/shared';
import { SidebarNavigation } from '@/components/layout/SidebarNavigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  getRolePortalLabel,
  getSessionDisplayName,
  type SidebarNavSection,
} from '@/config/navigation';
import { cn } from '@/lib/utils';

interface DashboardSidebarProps {
  sections: SidebarNavSection[];
  pathname: string | null;
  session: AuthMeResponse | null;
  isCollapsed: boolean;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  onLogout: () => void;
}

export function DashboardSidebar({
  sections,
  pathname,
  session,
  isCollapsed,
  mobileOpen,
  onMobileOpenChange,
  onLogout,
}: DashboardSidebarProps) {
  const displayName = getSessionDisplayName(session);
  const portalLabel = getRolePortalLabel(session?.user.role);

  return (
    <>
      {/* Desktop & Tablet Sticky Sidebar */}
      <aside
        aria-label="Dashboard sidebar"
        className={cn(
          'hidden shrink-0 flex-col border-r border-border bg-card transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-screen',
          isCollapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-border px-3',
            isCollapsed ? 'justify-center' : 'px-4',
          )}
        >
          <Link
            href="/"
            aria-label="HMS Health Home"
            className={cn(
              'flex items-center gap-2.5 font-bold tracking-tight text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-md',
              isCollapsed && 'justify-center',
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              H
            </span>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="truncate text-base leading-none text-navy">HMS Health</div>
                <div className="mt-1 truncate text-[11px] font-medium text-muted-foreground">
                  {portalLabel}
                </div>
              </div>
            )}
          </Link>
        </div>

        <SidebarNavigation
          sections={sections}
          pathname={pathname}
          isCollapsed={isCollapsed}
          ariaLabel="Sidebar navigation"
        />

        <div className="shrink-0 border-t border-border p-3">
          {!isCollapsed && session && (
            <div className="mb-2.5 rounded-lg bg-muted/50 px-3 py-2">
              <div className="truncate text-xs font-semibold text-navy">{displayName}</div>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span className="truncate text-[11px] text-muted-foreground">
                  {session.user.email}
                </span>
                <Badge variant="teal" className="shrink-0 px-1.5 py-0 text-[10px]">
                  {session.user.role}
                </Badge>
              </div>
            </div>
          )}

          {isCollapsed ? (
            <TooltipProvider delayDuration={150}>
              <div className="flex flex-col items-center">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={onLogout}
                      aria-label="Sign out"
                      className="h-9 w-9"
                    >
                      <LogOut className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Sign out</TooltipContent>
                </Tooltip>
              </div>
            </TooltipProvider>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start gap-2.5"
              onClick={onLogout}
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </Button>
          )}
        </div>
      </aside>

      {/* Mobile Off-Canvas Drawer */}
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="left" className="flex w-72 flex-col p-0">
          <SheetHeader className="border-b border-border px-5 py-4">
            <SheetTitle className="flex items-center gap-2.5 text-navy">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                H
              </span>
              <span>HMS Health</span>
            </SheetTitle>
            <SheetDescription>
              {session ? `${displayName} · ${session.user.role}` : portalLabel}
            </SheetDescription>
          </SheetHeader>

          <SidebarNavigation
            sections={sections}
            pathname={pathname}
            isCollapsed={false}
            onNavigate={() => onMobileOpenChange(false)}
            ariaLabel="Mobile navigation"
          />

          <div className="shrink-0 border-t border-border p-4">
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start gap-2.5"
              onClick={() => {
                onMobileOpenChange(false);
                onLogout();
              }}
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
