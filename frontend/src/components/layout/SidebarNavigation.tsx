'use client';

import React from 'react';
import Link from 'next/link';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { isNavItemActive, type SidebarNavSection } from '@/config/navigation';
import { cn } from '@/lib/utils';

interface SidebarNavigationProps {
  sections: SidebarNavSection[];
  pathname: string | null;
  isCollapsed?: boolean;
  onNavigate?: () => void;
  ariaLabel?: string;
}

export function SidebarNavigation({
  sections,
  pathname,
  isCollapsed = false,
  onNavigate,
  ariaLabel = 'Sidebar navigation',
}: SidebarNavigationProps) {
  if (sections.length === 0) return null;

  return (
    <TooltipProvider delayDuration={150}>
      <nav aria-label={ariaLabel} className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {sections.map((section) => (
          <div key={section.id} className="space-y-1">
            {!isCollapsed && (
              <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {section.title}
              </div>
            )}
            <ul className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(pathname, item);
                const linkNode = (
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    aria-label={isCollapsed ? item.label : undefined}
                    onClick={onNavigate}
                    className={cn(
                      'group flex items-center rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isCollapsed ? 'h-10 justify-center px-2' : 'gap-3 px-3 py-2.5',
                      active
                        ? 'bg-accent font-semibold text-navy shadow-sm'
                        : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        active ? 'text-primary' : 'text-muted-foreground group-hover:text-navy',
                      )}
                      aria-hidden="true"
                    />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );

                return (
                  <li key={item.href}>
                    {isCollapsed ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{linkNode}</TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      linkNode
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </TooltipProvider>
  );
}
