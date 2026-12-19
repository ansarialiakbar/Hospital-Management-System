'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { AdminAuditLogItem, AdminIssueItem, IssueStatus, PaginatedResponse } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import { adminService } from '@/services/admin.service';

interface AdminGovernanceTabProps {
  onMutated?: () => void;
}

export function AdminGovernanceTab({ onMutated }: AdminGovernanceTabProps) {
  const toast = useToast();
  const [subTab, setSubTab] = useState<'issues' | 'audit'>('issues');

  const [issuesData, setIssuesData] = useState<PaginatedResponse<AdminIssueItem> | null>(null);
  const [issueStatus, setIssueStatus] = useState<IssueStatus | ''>('');
  const [issuePage, setIssuePage] = useState(1);

  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [entityFilter, setEntityFilter] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editIssue, setEditIssue] = useState<AdminIssueItem | null>(null);
  const [nextIssueStatus, setNextIssueStatus] = useState<IssueStatus>('IN_PROGRESS');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (subTab === 'issues') {
        setIssuesData(
          await adminService.listIssues({
            status: issueStatus || undefined,
            page: issuePage,
            limit: 10,
          }),
        );
      } else {
        setLogs(
          await adminService.listAuditLogs({
            entityType: entityFilter || undefined,
            limit: 100,
          }),
        );
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load governance logs');
    } finally {
      setIsLoading(false);
    }
  }, [entityFilter, issuePage, issueStatus, subTab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editIssue) return;
    setIsSaving(true);
    setError(null);
    try {
      await adminService.updateIssue(editIssue.id, {
        status: nextIssueStatus,
        resolutionNotes: resolutionNotes.trim() || null,
      });
      toast.success('Reported issue updated');
      setEditIssue(null);
      await loadData();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Update failed');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('issues')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'issues' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Reported Issues
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              subTab === 'audit' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            System Activity Logs
          </button>
        </div>

        {subTab === 'issues' ? (
          <select
            value={issueStatus}
            onChange={(e) => {
              setIssueStatus(e.target.value as IssueStatus | '');
              setIssuePage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">All issue statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
        ) : (
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">All entity types</option>
            <option value="doctor">Doctors</option>
            <option value="patient">Patients</option>
            <option value="appointment">Appointments</option>
            <option value="refund">Refunds</option>
            <option value="clinic">Clinics</option>
            <option value="specialization">Specializations</option>
            <option value="service_catalog">Services Catalog</option>
            <option value="reported_issue">Reported Issues</option>
          </select>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : subTab === 'issues' ? (
        !issuesData || issuesData.items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No reported issues match this filter.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Subject &amp; Category</th>
                    <th className="px-4 py-3">Reporter</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {issuesData.items.map((issue) => (
                    <tr key={issue.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{issue.subject}</div>
                        <div className="text-xs text-slate-500">
                          {issue.category}
                          {issue.bookingReference ? ` · Ref ${issue.bookingReference}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{issue.reporterName}</div>
                        <div className="text-xs text-slate-500">
                          {issue.reporterEmail} · {issue.reporterRole}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                        <div>{issue.description}</div>
                        {issue.resolutionNotes && (
                          <div className="mt-1 text-teal-800">
                            Resolution: {issue.resolutionNotes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                          {issue.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditIssue(issue);
                            setNextIssueStatus(issue.status);
                            setResolutionNotes(issue.resolutionNotes ?? '');
                          }}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Update
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {issuesData.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {issuesData.pagination.page} of {issuesData.pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={issuePage <= 1}
                    onClick={() => setIssuePage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={issuePage >= issuesData.pagination.totalPages}
                    onClick={() => setIssuePage((p) => p + 1)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      ) : logs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No system activity logs found.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{log.action}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {log.actorEmail ?? 'System'}
                    {log.actorRole ? ` (${log.actorRole})` : ''}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {log.entityType}
                    {log.entityId ? ` · ${log.entityId.slice(0, 8)}` : ''}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-slate-500">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Resolve / Update Issue</h3>
            <p className="mt-1 text-sm text-slate-600">{editIssue.subject}</p>
            <form onSubmit={handleSaveIssue} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Status</label>
                <select
                  value={nextIssueStatus}
                  onChange={(e) => setNextIssueStatus(e.target.value as IssueStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="OPEN">Open</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Resolution Notes
                </label>
                <textarea
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Summary of investigation and action taken..."
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditIssue(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
