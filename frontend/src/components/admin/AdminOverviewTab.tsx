'use client';

import React from 'react';
import {
  AlertCircle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  Stethoscope,
  Users,
} from 'lucide-react';
import type { AdminDashboardOverview } from '@hms/shared';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getDoctorApprovalStatusMeta } from '@/lib/format';
import { formatCurrencyFromPaise } from '@/lib/format';
import { cn } from '@/lib/utils';

interface AdminOverviewTabProps {
  overview: AdminDashboardOverview;
  onNavigateTab: (tab: 'people' | 'catalog' | 'operations' | 'governance') => void;
}

export function AdminOverviewTab({ overview, onNavigateTab }: AdminOverviewTabProps) {
  const { stats, pendingDoctorApprovals, recentIssues, recentAuditLogs } = overview;

  const statCards = [
    {
      label: 'Total Patients',
      value: `${stats.activePatients} / ${stats.totalPatients} active`,
      icon: Users,
      accent: 'text-primary',
      highlight: false,
    },
    {
      label: 'Approved Doctors',
      value: `${stats.approvedDoctors} / ${stats.totalDoctors}`,
      icon: Stethoscope,
      accent: 'text-navy',
      highlight: false,
    },
    {
      label: 'Pending Approvals',
      value: String(stats.pendingDoctors),
      icon: Clock,
      accent: 'text-warning',
      highlight: stats.pendingDoctors > 0,
    },
    {
      label: "Today's Appointments",
      value: String(stats.todayAppointments),
      icon: CalendarCheck2,
      accent: 'text-info',
      highlight: false,
    },
    {
      label: 'Confirmed Active',
      value: String(stats.confirmedAppointments),
      icon: CheckCircle2,
      accent: 'text-success',
      highlight: false,
    },
    {
      label: 'Gross Revenue',
      value: formatCurrencyFromPaise(stats.totalRevenuePaise),
      icon: IndianRupee,
      accent: 'text-navy',
      highlight: false,
    },
    {
      label: 'Refunds Processed',
      value: formatCurrencyFromPaise(stats.refundedTotalPaise),
      icon: RefreshCw,
      accent: 'text-muted-foreground',
      highlight: false,
    },
    {
      label: 'Open Issues',
      value: String(stats.openIssuesCount),
      icon: AlertCircle,
      accent: 'text-destructive',
      highlight: stats.openIssuesCount > 0,
    },
  ];

  const totalAppointments = Math.max(stats.totalAppointments, 0);
  const confirmedShare =
    totalAppointments > 0 ? Math.round((stats.confirmedAppointments / totalAppointments) * 100) : 0;
  const cancelledShare =
    totalAppointments > 0 ? Math.round((stats.cancelledAppointments / totalAppointments) * 100) : 0;
  const completedOrOtherCount = Math.max(
    0,
    totalAppointments - stats.confirmedAppointments - stats.cancelledAppointments,
  );
  const otherShare = Math.max(0, 100 - confirmedShare - cancelledShare);

  const totalDoctors = Math.max(stats.totalDoctors, 0);
  const approvedDocShare =
    totalDoctors > 0 ? Math.round((stats.approvedDoctors / totalDoctors) * 100) : 0;
  const pendingDocShare =
    totalDoctors > 0 ? Math.round((stats.pendingDoctors / totalDoctors) * 100) : 0;

  const netRevenuePaise = Math.max(0, stats.totalRevenuePaise - stats.refundedTotalPaise);
  const retainedRevenueShare =
    stats.totalRevenuePaise > 0
      ? Math.round((netRevenuePaise / stats.totalRevenuePaise) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.label}
              className={cn(card.highlight && 'border-amber-300 bg-amber-50/40')}
            >
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <span>{card.label}</span>
                  <Icon className={cn('h-4 w-4', card.accent)} />
                </div>
                <div className="tabular-metric mt-2 text-2xl text-navy">{card.value}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Real-Backend Data Visualization Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Appointment Distribution</CardTitle>
            <CardDescription>
              Live share across {totalAppointments} recorded bookings
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              {totalAppointments > 0 && (
                <>
                  <div
                    className="bg-primary transition-all"
                    style={{ width: `${confirmedShare}%` }}
                    title={`Confirmed: ${stats.confirmedAppointments}`}
                  />
                  <div
                    className="bg-navy transition-all"
                    style={{ width: `${otherShare}%` }}
                    title={`Completed / Other: ${completedOrOtherCount}`}
                  />
                  <div
                    className="bg-destructive transition-all"
                    style={{ width: `${cancelledShare}%` }}
                    title={`Cancelled: ${stats.cancelledAppointments}`}
                  />
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="h-2 w-2 rounded-full bg-primary" />
                  <span>Confirmed</span>
                </div>
                <div className="tabular-metric mt-1 text-base text-navy">
                  {stats.confirmedAppointments} ({confirmedShare}%)
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="h-2 w-2 rounded-full bg-navy" />
                  <span>Completed / Other</span>
                </div>
                <div className="tabular-metric mt-1 text-base text-navy">
                  {completedOrOtherCount} ({totalAppointments > 0 ? otherShare : 0}%)
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="h-2 w-2 rounded-full bg-destructive" />
                  <span>Cancelled</span>
                </div>
                <div className="tabular-metric mt-1 text-base text-navy">
                  {stats.cancelledAppointments} ({cancelledShare}%)
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Platform Health &amp; Net Revenue</CardTitle>
            <CardDescription>
              Directory verification progress and retained consultation revenue
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Verified Doctors</span>
                <span className="tabular-nums text-muted-foreground">
                  {stats.approvedDoctors} approved · {stats.pendingDoctors} pending ({approvedDocShare}%)
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="bg-success transition-all"
                  style={{ width: `${approvedDocShare}%` }}
                />
                <div
                  className="bg-warning transition-all"
                  style={{ width: `${pendingDocShare}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Net Consultation Revenue</span>
                <span className="tabular-nums text-muted-foreground">
                  {formatCurrencyFromPaise(netRevenuePaise)} retained ({retainedRevenueShare}%)
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="bg-primary transition-all"
                  style={{ width: `${retainedRevenueShare}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
              <div className="rounded-lg border border-border px-3 py-2">
                <span className="text-muted-foreground">Clinics</span>
                <div className="tabular-metric text-sm text-navy">{stats.totalClinics}</div>
              </div>
              <div className="rounded-lg border border-border px-3 py-2">
                <span className="text-muted-foreground">Specialties</span>
                <div className="tabular-metric text-sm text-navy">{stats.totalSpecializations}</div>
              </div>
              <div className="rounded-lg border border-border px-3 py-2">
                <span className="text-muted-foreground">Catalog Services</span>
                <div className="tabular-metric text-sm text-navy">{stats.totalServices}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-3">
            <CardTitle className="text-base">Pending Doctor Approvals</CardTitle>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => onNavigateTab('people')}
            >
              Review All
            </Button>
          </CardHeader>
          <CardContent className="pt-3">
            {pendingDoctorApprovals.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No pending doctor applications.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {pendingDoctorApprovals.slice(0, 5).map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <div className="font-medium text-navy">{doc.fullName}</div>
                      <div className="text-xs text-muted-foreground">
                        {doc.registrationNumber} · {doc.clinicName}, {doc.city}
                      </div>
                    </div>
                    <StatusBadge meta={getDoctorApprovalStatusMeta(doc.approvalStatus)} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-3">
            <CardTitle className="text-base">Recent Reported Issues</CardTitle>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => onNavigateTab('governance')}
            >
              Manage Issues
            </Button>
          </CardHeader>
          <CardContent className="pt-3">
            {recentIssues.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No reported issues recorded.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {recentIssues.map((issue) => (
                  <li key={issue.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div>
                      <div className="font-medium text-navy">{issue.subject}</div>
                      <div className="text-xs text-muted-foreground">
                        {issue.category} · {issue.reporterName} ({issue.reporterRole})
                      </div>
                    </div>
                    <Badge
                      variant={
                        issue.status === 'OPEN'
                          ? 'warning'
                          : issue.status === 'IN_PROGRESS'
                            ? 'info'
                            : 'success'
                      }
                    >
                      {issue.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-3">
          <CardTitle className="text-base">Recent System Activity Logs</CardTitle>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            onClick={() => onNavigateTab('governance')}
          >
            View Full Audit Log
          </Button>
        </CardHeader>
        <CardContent className="pt-3">
          {recentAuditLogs.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No administrative actions logged yet.
            </p>
          ) : (
            <ul className="divide-y divide-border text-xs">
              {recentAuditLogs.slice(0, 6).map((log) => (
                <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-mono font-semibold text-navy">{log.action}</span>
                    <span className="ml-2 text-muted-foreground">
                      {log.entityType}
                      {log.actorEmail ? ` · by ${log.actorEmail}` : ''}
                    </span>
                  </div>
                  <time className="text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
