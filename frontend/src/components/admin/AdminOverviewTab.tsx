'use client';

import React from 'react';
import type { AdminDashboardOverview } from '@hms/shared';
import { formatCurrencyFromPaise } from '@/lib/format';

interface AdminOverviewTabProps {
  overview: AdminDashboardOverview;
  onNavigateTab: (tab: 'people' | 'catalog' | 'operations' | 'governance') => void;
}

export function AdminOverviewTab({ overview, onNavigateTab }: AdminOverviewTabProps) {
  const { stats, pendingDoctorApprovals, recentIssues, recentAuditLogs } = overview;

  const statCards = [
    { label: 'Total Patients', value: `${stats.activePatients} / ${stats.totalPatients} active` },
    { label: 'Approved Doctors', value: `${stats.approvedDoctors} / ${stats.totalDoctors}` },
    { label: 'Pending Approvals', value: String(stats.pendingDoctors), highlight: stats.pendingDoctors > 0 },
    { label: "Today's Appointments", value: String(stats.todayAppointments) },
    { label: 'Confirmed Active', value: String(stats.confirmedAppointments) },
    { label: 'Gross Revenue', value: formatCurrencyFromPaise(stats.totalRevenuePaise) },
    { label: 'Refunds Processed', value: formatCurrencyFromPaise(stats.refundedTotalPaise) },
    { label: 'Open Issues', value: String(stats.openIssuesCount), highlight: stats.openIssuesCount > 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border bg-white p-5 shadow-sm ${
              card.highlight ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'
            }`}
          >
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {card.label}
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{card.value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Pending Doctor Approvals</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('people')}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Review All
            </button>
          </div>
          {pendingDoctorApprovals.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No pending doctor applications.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {pendingDoctorApprovals.slice(0, 5).map((doc) => (
                <li key={doc.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-medium text-slate-900">{doc.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {doc.registrationNumber} · {doc.clinicName}, {doc.city}
                    </div>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    PENDING
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Recent Reported Issues</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('governance')}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Manage Issues
            </button>
          </div>
          {recentIssues.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No reported issues recorded.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {recentIssues.map((issue) => (
                <li key={issue.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div>
                    <div className="font-medium text-slate-900">{issue.subject}</div>
                    <div className="text-xs text-slate-500">
                      {issue.category} · {issue.reporterName} ({issue.reporterRole})
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    {issue.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Recent System Activity Logs</h2>
          <button
            type="button"
            onClick={() => onNavigateTab('governance')}
            className="text-xs font-semibold text-teal-700 hover:underline"
          >
            View Full Audit Log
          </button>
        </div>
        {recentAuditLogs.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No administrative actions logged yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {recentAuditLogs.slice(0, 6).map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                  <span className="ml-2 text-slate-500">
                    {log.entityType}
                    {log.actorEmail ? ` · by ${log.actorEmail}` : ''}
                  </span>
                </div>
                <time className="text-slate-500">{new Date(log.createdAt).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
