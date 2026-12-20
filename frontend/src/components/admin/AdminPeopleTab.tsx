'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Users } from 'lucide-react';
import type {
  AdminDoctorItem,
  AdminPatientItem,
  DoctorApprovalStatus,
  PaginatedResponse,
} from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge, StatusBadge } from '@/components/ui/badge';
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
import { Input } from '@/components/ui/input';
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
import { formatCurrencyFromPaise, getDoctorApprovalStatusMeta } from '@/lib/format';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin.service';

interface AdminPeopleTabProps {
  onMutated?: () => void;
}

const ALL_STATUS = '__ALL__';

export function AdminPeopleTab({ onMutated }: AdminPeopleTabProps) {
  const toast = useToast();
  const [subTab, setSubTab] = useState<'doctors' | 'patients'>('doctors');

  const [doctors, setDoctors] = useState<AdminDoctorItem[]>([]);
  const [docStatus, setDocStatus] = useState<DoctorApprovalStatus | ''>('');
  const [docSearch, setDocSearch] = useState('');
  const [docSort, setDocSort] = useState<'default' | 'name' | 'appointments'>('default');
  const [isLoadingDoctors, setIsLoadingDoctors] = useState(true);
  const [busyDoctorId, setBusyDoctorId] = useState<string | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<{
    doctor: AdminDoctorItem;
    status: 'REJECTED' | 'SUSPENDED';
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [confirmDoctorToggle, setConfirmDoctorToggle] = useState<AdminDoctorItem | null>(null);

  const [patientsData, setPatientsData] = useState<PaginatedResponse<AdminPatientItem> | null>(
    null,
  );
  const [patientSearch, setPatientSearch] = useState('');
  const [patientSort, setPatientSort] = useState<'default' | 'name' | 'paid'>('default');
  const [patientPage, setPatientPage] = useState(1);
  const [isLoadingPatients, setIsLoadingPatients] = useState(false);
  const [busyPatientId, setBusyPatientId] = useState<string | null>(null);
  const [confirmPatientToggle, setConfirmPatientToggle] = useState<AdminPatientItem | null>(null);

  const [error, setError] = useState<string | null>(null);

  const loadDoctors = useCallback(async () => {
    setIsLoadingDoctors(true);
    setError(null);
    try {
      const list = await adminService.listDoctors(
        docStatus || undefined,
        docSearch.trim() || undefined,
      );
      setDoctors(list);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctors');
    } finally {
      setIsLoadingDoctors(false);
    }
  }, [docSearch, docStatus]);

  const loadPatients = useCallback(async () => {
    setIsLoadingPatients(true);
    setError(null);
    try {
      const res = await adminService.listPatients({
        q: patientSearch.trim() || undefined,
        page: patientPage,
        limit: 10,
      });
      setPatientsData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load patients');
    } finally {
      setIsLoadingPatients(false);
    }
  }, [patientPage, patientSearch]);

  useEffect(() => {
    if (subTab === 'doctors') {
      void loadDoctors();
    } else {
      void loadPatients();
    }
  }, [loadDoctors, loadPatients, subTab]);

  const sortedDoctors = useMemo(() => {
    if (docSort === 'default') return doctors;
    return [...doctors].sort((a, b) => {
      if (docSort === 'name') return a.fullName.localeCompare(b.fullName);
      return b.totalAppointments - a.totalAppointments;
    });
  }, [docSort, doctors]);

  const sortedPatients = useMemo(() => {
    if (!patientsData) return [];
    if (patientSort === 'default') return patientsData.items;
    return [...patientsData.items].sort((a, b) => {
      if (patientSort === 'name') return a.fullName.localeCompare(b.fullName);
      return b.totalPaidPaise - a.totalPaidPaise;
    });
  }, [patientSort, patientsData]);

  const handleApproveDoctor = async (doctorId: string) => {
    setBusyDoctorId(doctorId);
    setError(null);
    try {
      await adminService.decideDoctorApproval(doctorId, { status: 'APPROVED' });
      toast.success('Doctor profile approved');
      await loadDoctors();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to approve';
      setError(msg);
      toast.error('Approval failed', msg);
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleSubmitDecisionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget || !decisionReason.trim()) return;
    setBusyDoctorId(decisionTarget.doctor.id);
    setError(null);
    try {
      await adminService.decideDoctorApproval(decisionTarget.doctor.id, {
        status: decisionTarget.status,
        rejectionReason: decisionReason.trim(),
      });
      toast.success(`Doctor account ${decisionTarget.status.toLowerCase()}`);
      setDecisionTarget(null);
      setDecisionReason('');
      await loadDoctors();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.getReadableMessage() : 'Update failed';
      setError(msg);
      toast.error('Update failed', msg);
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleToggleDoctorActive = async (doc: AdminDoctorItem) => {
    setBusyDoctorId(doc.id);
    setError(null);
    try {
      await adminService.updateDoctorStatus(doc.id, {
        isActive: !doc.userIsActive,
        reason: doc.userIsActive ? 'Deactivated by admin' : 'Reactivated by admin',
      });
      toast.success(doc.userIsActive ? 'Doctor account deactivated' : 'Doctor account activated');
      setConfirmDoctorToggle(null);
      await loadDoctors();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to update doctor status';
      setError(msg);
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleTogglePatientActive = async (patient: AdminPatientItem) => {
    setBusyPatientId(patient.id);
    setError(null);
    try {
      await adminService.updatePatientStatus(patient.id, {
        isActive: !patient.isActive,
        reason: patient.isActive ? 'Deactivated by admin' : 'Reactivated by admin',
      });
      toast.success(patient.isActive ? 'Patient account deactivated' : 'Patient account activated');
      setConfirmPatientToggle(null);
      await loadPatients();
      onMutated?.();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to update patient status';
      setError(msg);
    } finally {
      setBusyPatientId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-muted/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('doctors')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition',
              subTab === 'doctors'
                ? 'bg-card text-navy shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Doctors &amp; Approvals
          </button>
          <button
            type="button"
            onClick={() => setSubTab('patients')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-xs font-semibold transition',
              subTab === 'patients'
                ? 'bg-card text-navy shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Patients
          </button>
        </div>

        {subTab === 'doctors' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Search name, reg #, clinic..."
                className="w-56 pl-8"
              />
            </div>
            <Select
              value={docStatus || ALL_STATUS}
              onValueChange={(val) =>
                setDocStatus(val === ALL_STATUS ? '' : (val as DoctorApprovalStatus))
              }
            >
              <SelectTrigger className="w-44" aria-label="Filter approval status">
                <SelectValue placeholder="All approval statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATUS}>All approval statuses</SelectItem>
                <SelectItem value="PENDING">Pending Approval</SelectItem>
                <SelectItem value="APPROVED">Approved</SelectItem>
                <SelectItem value="REJECTED">Rejected</SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={docSort}
              onValueChange={(val) => setDocSort(val as 'default' | 'name' | 'appointments')}
            >
              <SelectTrigger className="w-40" aria-label="Sort doctors">
                <SelectValue placeholder="Sort doctors" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default Order</SelectItem>
                <SelectItem value="name">Sort by Name</SelectItem>
                <SelectItem value="appointments">Most Appointments</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                value={patientSearch}
                onChange={(e) => {
                  setPatientSearch(e.target.value);
                  setPatientPage(1);
                }}
                placeholder="Search patient name, email, city..."
                className="w-60 pl-8"
              />
            </div>
            <Select
              value={patientSort}
              onValueChange={(val) => setPatientSort(val as 'default' | 'name' | 'paid')}
            >
              <SelectTrigger className="w-40" aria-label="Sort patients">
                <SelectValue placeholder="Sort patients" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default Order</SelectItem>
                <SelectItem value="name">Sort by Name</SelectItem>
                <SelectItem value="paid">Highest Total Paid</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {subTab === 'doctors' ? (
        isLoadingDoctors ? (
          <Skeleton className="h-48 w-full rounded-xl" />
        ) : sortedDoctors.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No doctor accounts found"
            description="No doctor accounts match your current filter criteria."
          />
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Registration #</TableHead>
                  <TableHead>Clinic / City</TableHead>
                  <TableHead>Approval</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedDoctors.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell>
                      <div className="font-medium text-navy">{doc.fullName}</div>
                      <div className="text-xs text-muted-foreground">{doc.email}</div>
                      {doc.primarySpecialization && (
                        <div className="text-xs font-medium text-primary">
                          {doc.primarySpecialization}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-foreground">
                      {doc.registrationNumber}
                    </TableCell>
                    <TableCell>
                      <div className="text-foreground">{doc.clinicName}</div>
                      <div className="text-xs text-muted-foreground">
                        {doc.city}, {doc.state}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge meta={getDoctorApprovalStatusMeta(doc.approvalStatus)} />
                    </TableCell>
                    <TableCell>
                      <Badge variant={doc.userIsActive ? 'success' : 'destructive'}>
                        {doc.userIsActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {doc.approvalStatus !== 'APPROVED' && (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            disabled={busyDoctorId === doc.id}
                            onClick={() => void handleApproveDoctor(doc.id)}
                          >
                            Approve
                          </Button>
                        )}
                        {doc.approvalStatus !== 'REJECTED' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 border-red-200 px-2.5 text-xs text-destructive hover:bg-red-50 hover:text-destructive"
                            disabled={busyDoctorId === doc.id}
                            onClick={() => {
                              setDecisionTarget({ doctor: doc, status: 'REJECTED' });
                              setDecisionReason('');
                            }}
                          >
                            Reject
                          </Button>
                        )}
                        {doc.approvalStatus === 'APPROVED' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 border-amber-300 px-2.5 text-xs text-amber-800 hover:bg-amber-50"
                            disabled={busyDoctorId === doc.id}
                            onClick={() => {
                              setDecisionTarget({ doctor: doc, status: 'SUSPENDED' });
                              setDecisionReason('');
                            }}
                          >
                            Suspend
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => setConfirmDoctorToggle(doc)}
                        >
                          {doc.userIsActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )
      ) : isLoadingPatients ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : !patientsData || sortedPatients.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No patient accounts found"
          description="No patient accounts match your search query."
        />
      ) : (
        <div className="space-y-3">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Appointments</TableHead>
                  <TableHead>Total Paid</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedPatients.map((pat) => (
                  <TableRow key={pat.id}>
                    <TableCell>
                      <div className="font-medium text-navy">{pat.fullName}</div>
                      <div className="text-xs text-muted-foreground">{pat.email}</div>
                      {pat.phone && <div className="text-xs text-muted-foreground">{pat.phone}</div>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {[pat.city, pat.state].filter(Boolean).join(', ') || '—'}
                    </TableCell>
                    <TableCell className="tabular-nums text-foreground">
                      {pat.totalAppointments}
                    </TableCell>
                    <TableCell className="font-medium tabular-nums text-navy">
                      {formatCurrencyFromPaise(pat.totalPaidPaise)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={pat.isActive ? 'success' : 'destructive'}>
                        {pat.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        disabled={busyPatientId === pat.id}
                        onClick={() => setConfirmPatientToggle(pat)}
                      >
                        {pat.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          {patientsData.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {patientsData.pagination.page} of {patientsData.pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={patientPage <= 1}
                  onClick={() => setPatientPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={patientPage >= patientsData.pagination.totalPages}
                  onClick={() => setPatientPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog
        open={Boolean(decisionTarget)}
        onOpenChange={(open) => {
          if (!open) setDecisionTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          {decisionTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {decisionTarget.status === 'REJECTED'
                    ? 'Reject Doctor Profile'
                    : 'Suspend Doctor'}
                </DialogTitle>
                <DialogDescription>{decisionTarget.doctor.fullName}</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmitDecisionModal} className="space-y-4">
                <FormField label="Reason" htmlFor="admin-decision-reason" required>
                  <Textarea
                    id="admin-decision-reason"
                    required
                    minLength={3}
                    rows={3}
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder="Provide verification feedback or suspension reason..."
                  />
                </FormField>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDecisionTarget(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={busyDoctorId === decisionTarget.doctor.id}
                  >
                    Confirm {decisionTarget.status}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(confirmDoctorToggle)}
        onOpenChange={(open) => {
          if (!open) setConfirmDoctorToggle(null);
        }}
      >
        <AlertDialogContent>
          {confirmDoctorToggle && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirmDoctorToggle.userIsActive
                    ? 'Deactivate Doctor Account?'
                    : 'Activate Doctor Account?'}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirmDoctorToggle.userIsActive
                    ? `${confirmDoctorToggle.fullName} will be signed out and blocked from accessing the doctor portal until reactivated.`
                    : `Restore portal access for ${confirmDoctorToggle.fullName}.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={busyDoctorId === confirmDoctorToggle.id}
                  onClick={() => void handleToggleDoctorActive(confirmDoctorToggle)}
                >
                  {confirmDoctorToggle.userIsActive ? 'Deactivate' : 'Activate'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(confirmPatientToggle)}
        onOpenChange={(open) => {
          if (!open) setConfirmPatientToggle(null);
        }}
      >
        <AlertDialogContent>
          {confirmPatientToggle && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirmPatientToggle.isActive
                    ? 'Deactivate Patient Account?'
                    : 'Activate Patient Account?'}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirmPatientToggle.isActive
                    ? `${confirmPatientToggle.fullName} will no longer be able to sign in or create bookings.`
                    : `Restore account access for ${confirmPatientToggle.fullName}.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={busyPatientId === confirmPatientToggle.id}
                  onClick={() => void handleTogglePatientActive(confirmPatientToggle)}
                >
                  {confirmPatientToggle.isActive ? 'Deactivate' : 'Activate'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
