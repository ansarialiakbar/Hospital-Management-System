'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle2,
} from 'lucide-react';
import type { AuthMeResponse } from '@hms/shared';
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
  getDefaultProfilePathForRole,
  getRolePortalLabel,
  getSessionDisplayName,
} from '@/config/navigation';

interface DashboardHeaderProps {
  pageTitle: string;
  session: AuthMeResponse | null;
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onLogout: () => void;
}

export function DashboardHeader({
  pageTitle,
  session,
  isSidebarCollapsed,
  onToggleSidebar,
  onOpenMobileSidebar,
  onLogout,
}: DashboardHeaderProps) {
  const router = useRouter();
  const displayName = getSessionDisplayName(session);
  const portalLabel = getRolePortalLabel(session?.user.role);
  const profilePath = getDefaultProfilePathForRole(session?.user.role);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="md:hidden"
          aria-label="Open navigation menu"
          onClick={onOpenMobileSidebar}
        >
          <Menu className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="hidden h-8 w-8 text-muted-foreground hover:text-navy md:inline-flex"
          aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!isSidebarCollapsed}
          onClick={onToggleSidebar}
        >
          {isSidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </Button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate font-medium text-primary">{portalLabel}</span>
            <span aria-hidden="true">/</span>
            <span className="truncate">{pageTitle}</span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {session && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Account menu"
                className="max-w-[260px] items-center gap-2"
              >
                <UserCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="hidden truncate text-xs font-medium text-foreground sm:inline">
                  {displayName}
                </span>
                <Badge variant="teal" className="px-1.5 py-0 text-[10px]">
                  {session.user.role}
                </Badge>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <div className="truncate text-xs font-semibold text-navy">{displayName}</div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {session.user.email} · {session.user.role}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {profilePath && (
                <DropdownMenuItem onSelect={() => router.push(profilePath)}>
                  {session.user.role === 'ADMIN' ? 'Admin Console' : 'My Profile'}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onLogout} className="text-destructive focus:text-destructive">
                <LogOut className="mr-2 h-3.5 w-3.5" />
                <span>Sign out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
}
