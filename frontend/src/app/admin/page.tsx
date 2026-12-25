'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CreditCard,
  LayoutDashboard,
  Phone,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { AdminDashboardOverview } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { AdminCatalogTab } from '@/components/admin/AdminCatalogTab';
import { AdminContactSettingsTab } from '@/components/admin/AdminContactSettingsTab';
import { AdminGovernanceTab } from '@/components/admin/AdminGovernanceTab';
import { AdminOperationsTab } from '@/components/admin/AdminOperationsTab';
import { AdminOverviewTab } from '@/components/admin/AdminOverviewTab';
import { AdminPeopleTab } from '@/components/admin/AdminPeopleTab';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin.service';

type AdminTab = 'overview' | 'people' | 'catalog' | 'operations' | 'governance' | 'contact';

const ADMIN_TABS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview & Stats', icon: LayoutDashboard },
  { id: 'people', label: 'Doctors & Patients', icon: Users },
  { id: 'catalog', label: 'Clinics & Catalog', icon: Building2 },
  { id: 'operations', label: 'Appointments & Refunds', icon: CreditCard },
  { id: 'governance', label: 'Issues & Activity Logs', icon: ShieldAlert },
  { id: 'contact', label: 'Contact & Footer', icon: Phone },
];

export default function AdminPortalPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminDashboardOverview | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoadingOverview(true);
    setError(null);
    try {
      const res = await adminService.getDashboard();
      setOverview(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load admin dashboard');
    } finally {
      setIsLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const getTabBadgeCount = (tabId: AdminTab): number => {
    if (!overview) return 0;
    switch (tabId) {
      case 'people':
        return overview.stats.pendingDoctors;
      case 'operations':
        return overview.stats.pendingRefundsCount;
      case 'governance':
        return overview.stats.openIssuesCount;
      default:
        return 0;
    }
  };

  return (
    <AuthGuard allowedRoles={['ADMIN']}>
      <PortalShell
        title="Admin Governance Console"
        subtitle="Platform analytics, doctor & patient management, clinics, payments, refunds, reported issues, and audit logs."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadOverview()}
          >
            <Activity className="h-4 w-4 text-primary" />
            <span>Refresh Metrics</span>
          </Button>
        }
      >
        <div className="space-y-5">
          <Card className="p-2">
            <nav
              aria-label="Admin sections"
              className="flex gap-1.5 overflow-x-auto"
            >
              {ADMIN_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                const badgeCount = getTabBadgeCount(tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-label={tab.label}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'flex min-h-[40px] shrink-0 items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'bg-navy text-navy-foreground shadow-sm'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className={cn('h-4 w-4 shrink-0', active && 'text-teal-300')} />
                      <span className="whitespace-nowrap">{tab.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <Badge
                        variant={active ? 'teal' : 'warning'}
                        className="px-1.5 py-0 text-[10px] tabular-nums"
                      >
                        {badgeCount}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </nav>
          </Card>

          <div className="min-w-0 space-y-5">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {activeTab === 'overview' &&
              (isLoadingOverview ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                      <Card key={i}>
                        <CardContent className="p-5">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="mt-3 h-7 w-20" />
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                  <Skeleton className="h-56 w-full rounded-xl" />
                </div>
              ) : overview ? (
                <AdminOverviewTab overview={overview} onNavigateTab={setActiveTab} />
              ) : null)}

            {activeTab === 'people' && <AdminPeopleTab onMutated={() => void loadOverview()} />}
            {activeTab === 'catalog' && <AdminCatalogTab onMutated={() => void loadOverview()} />}
            {activeTab === 'operations' && (
              <AdminOperationsTab onMutated={() => void loadOverview()} />
            )}
            {activeTab === 'governance' && (
              <AdminGovernanceTab onMutated={() => void loadOverview()} />
            )}
            {activeTab === 'contact' && <AdminContactSettingsTab />}
          </div>
        </div>
      </PortalShell>
    </AuthGuard>
  );
}
