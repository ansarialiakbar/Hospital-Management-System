'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { AdminDashboardOverview } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { AdminCatalogTab } from '@/components/admin/AdminCatalogTab';
import { AdminGovernanceTab } from '@/components/admin/AdminGovernanceTab';
import { AdminOperationsTab } from '@/components/admin/AdminOperationsTab';
import { AdminOverviewTab } from '@/components/admin/AdminOverviewTab';
import { AdminPeopleTab } from '@/components/admin/AdminPeopleTab';
import { ApiClientError } from '@/lib/api-client';
import { adminService } from '@/services/admin.service';

type AdminTab = 'overview' | 'people' | 'catalog' | 'operations' | 'governance';

const ADMIN_TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'overview', label: 'Overview & Stats' },
  { id: 'people', label: 'Doctors & Patients' },
  { id: 'catalog', label: 'Clinics & Catalog' },
  { id: 'operations', label: 'Appointments & Refunds' },
  { id: 'governance', label: 'Issues & Activity Logs' },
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

  return (
    <AuthGuard allowedRoles={['ADMIN']}>
      <PortalShell
        title="Admin Governance Console"
        subtitle="Platform analytics, doctor & patient management, clinics, payments, refunds, reported issues, and audit logs."
      >
        <div className="mb-6 flex flex-wrap gap-2">
          {ADMIN_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {activeTab === 'overview' &&
          (isLoadingOverview ? (
            <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ) : overview ? (
            <AdminOverviewTab overview={overview} onNavigateTab={setActiveTab} />
          ) : null)}

        {activeTab === 'people' && <AdminPeopleTab onMutated={() => void loadOverview()} />}
        {activeTab === 'catalog' && <AdminCatalogTab onMutated={() => void loadOverview()} />}
        {activeTab === 'operations' && <AdminOperationsTab onMutated={() => void loadOverview()} />}
        {activeTab === 'governance' && <AdminGovernanceTab onMutated={() => void loadOverview()} />}
      </PortalShell>
    </AuthGuard>
  );
}
