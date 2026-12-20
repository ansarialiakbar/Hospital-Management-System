'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { AdminAuditLogItem, AdminIssueItem, IssueStatus, PaginatedResponse } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin.service';

interface AdminGovernanceTabProps {
  onMutated?: () => void;
}

const ALL_VALUE = '__ALL__';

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
        <div className="inline-flex rounded-xl border border-border bg-muted/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('issues')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition',
              subTab === 'issues'
                ? 'bg-card text-navy shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Reported Issues
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition',
              subTab === 'audit'
                ? 'bg-card text-navy shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            System Activity Logs
          </button>
        </div>

        {subTab === 'issues' ? (
          <Select
            value={issueStatus || ALL_VALUE}
            onValueChange={(val) => {
              setIssueStatus(val === ALL_VALUE ? '' : (val as IssueStatus));
              setIssuePage(1);
            }}
          >
            <SelectTrigger className="w-44" aria-label="Filter issue status">
              <SelectValue placeholder="All issue statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All issue statuses</SelectItem>
              <SelectItem value="OPEN">Open</SelectItem>
              <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
              <SelectItem value="RESOLVED">Resolved</SelectItem>
              <SelectItem value="CLOSED">Closed</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Select
            value={entityFilter || ALL_VALUE}
            onValueChange={(val) => setEntityFilter(val === ALL_VALUE ? '' : val)}
          >
            <SelectTrigger className="w-48" aria-label="Filter entity type">
              <SelectValue placeholder="All entity types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All entity types</SelectItem>
              <SelectItem value="doctor">Doctors</SelectItem>
              <SelectItem value="patient">Patients</SelectItem>
              <SelectItem value="appointment">Appointments</SelectItem>
              <SelectItem value="refund">Refunds</SelectItem>
              <SelectItem value="clinic">Clinics</SelectItem>
              <SelectItem value="specialization">Specializations</SelectItem>
              <SelectItem value="service_catalog">Services Catalog</SelectItem>
              <SelectItem value="reported_issue">Reported Issues</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : subTab === 'issues' ? (
        !issuesData || issuesData.items.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No reported issues match this filter"
            description="User-submitted escalations and billing/support tickets appear here."
          />
        ) : (
          <div className="space-y-3">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Subject &amp; Category</TableHead>
                    <TableHead>Reporter</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {issuesData.items.map((issue) => (
                    <TableRow key={issue.id}>
                      <TableCell>
                        <div className="font-medium text-navy">{issue.subject}</div>
                        <div className="text-xs text-muted-foreground">
                          {issue.category}
                          {issue.bookingReference ? ` · Ref ${issue.bookingReference}` : ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-foreground">{issue.reporterName}</div>
                        <div className="text-xs text-muted-foreground">
                          {issue.reporterEmail} · {issue.reporterRole}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">
                        <div>{issue.description}</div>
                        {issue.resolutionNotes && (
                          <div className="mt-1 font-medium text-primary">
                            Resolution: {issue.resolutionNotes}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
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
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => {
                            setEditIssue(issue);
                            setNextIssueStatus(issue.status);
                            setResolutionNotes(issue.resolutionNotes ?? '');
                          }}
                        >
                          Update
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
            {issuesData.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {issuesData.pagination.page} of {issuesData.pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={issuePage <= 1}
                    onClick={() => setIssuePage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={issuePage >= issuesData.pagination.totalPages}
                    onClick={() => setIssuePage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="No system activity logs found"
          description="Administrative actions will be recorded chronologically here."
        />
      ) : (
        <Card className="overflow-hidden">
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString()}
                  </TableCell>
                  <TableCell className="font-mono font-semibold text-navy">{log.action}</TableCell>
                  <TableCell className="text-foreground">
                    {log.actorEmail ?? 'System'}
                    {log.actorRole ? ` (${log.actorRole})` : ''}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {log.entityType}
                    {log.entityId ? ` · ${log.entityId.slice(0, 8)}` : ''}
                  </TableCell>
                  <TableCell className="max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                    {JSON.stringify(log.metadata)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog
        open={Boolean(editIssue)}
        onOpenChange={(open) => {
          if (!open) setEditIssue(null);
        }}
      >
        <DialogContent className="max-w-md">
          {editIssue && (
            <>
              <DialogHeader>
                <DialogTitle>Resolve / Update Issue</DialogTitle>
                <DialogDescription>{editIssue.subject}</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSaveIssue} className="space-y-4">
                <FormField label="Status" htmlFor="issue-next-status">
                  <Select
                    value={nextIssueStatus}
                    onValueChange={(val) => setNextIssueStatus(val as IssueStatus)}
                  >
                    <SelectTrigger id="issue-next-status">
                      <SelectValue placeholder="Choose status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="OPEN">Open</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="RESOLVED">Resolved</SelectItem>
                      <SelectItem value="CLOSED">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="Resolution Notes" htmlFor="issue-resolution-notes">
                  <Textarea
                    id="issue-resolution-notes"
                    rows={3}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    placeholder="Summary of investigation and action taken..."
                  />
                </FormField>

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setEditIssue(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Update'}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
