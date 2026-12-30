'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  AdminCatalogServiceItem,
  AdminClinicItem,
  AdminSpecializationItem,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

const SPECIALTY_ICON_OPTIONS = [
  { value: 'stethoscope', label: 'General Medicine (Stethoscope)' },
  { value: 'heart', label: 'Cardiology (Heart)' },
  { value: 'sparkles', label: 'Dermatology (Skin)' },
  { value: 'bone', label: 'Orthopedics (Bone)' },
  { value: 'brain', label: 'Neurology (Brain)' },
  { value: 'baby', label: 'Pediatrics (Baby)' },
  { value: 'gynecology', label: 'Gynecology (Activity)' },
  { value: 'dentistry', label: 'Dentistry (Smile)' },
  { value: 'eye', label: 'Ophthalmology (Eye)' },
  { value: 'ear', label: 'ENT (Ear)' },
] as const;

const SELECT_CLASSES =
  'flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

interface AdminCatalogTabProps {
  onMutated?: () => void;
}

export function AdminCatalogTab({ onMutated }: AdminCatalogTabProps) {
  const toast = useToast();
  const [section, setSection] = useState<'specializations' | 'services' | 'clinics'>(
    'specializations',
  );
  const [specializations, setSpecializations] = useState<AdminSpecializationItem[]>([]);
  const [services, setServices] = useState<AdminCatalogServiceItem[]>([]);
  const [clinics, setClinics] = useState<AdminClinicItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Forms
  const [specName, setSpecName] = useState('');
  const [specDesc, setSpecDesc] = useState('');
  const [specIcon, setSpecIcon] = useState('stethoscope');
  const [editingSpec, setEditingSpec] = useState<AdminSpecializationItem | null>(null);
  const [editSpecForm, setEditSpecForm] = useState({
    name: '',
    description: '',
    icon: 'stethoscope',
    isActive: true,
  });
  const [deletingSpec, setDeletingSpec] = useState<AdminSpecializationItem | null>(null);
  const [isDeletingSpec, setIsDeletingSpec] = useState(false);
  const [svcName, setSvcName] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [clinicForm, setClinicForm] = useState({
    name: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    phone: '',
  });
  const [isSaving, setIsSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [specs, svcs, cls] = await Promise.all([
        adminService.listSpecializations(),
        adminService.listServices(),
        adminService.listClinics(),
      ]);
      setSpecializations(specs);
      setServices(svcs);
      setClinics(cls);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load catalog records');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      await adminService.createSpecialization({
        name: specName,
        description: specDesc || null,
        icon: specIcon || null,
        isActive: true,
      });
      setSpecName('');
      setSpecDesc('');
      setSpecIcon('stethoscope');
      toast.success('Specialty added and published to homepage');
      await loadAll();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Create failed');
    } finally {
      setIsSaving(false);
    }
  };

  const openEditSpec = (spec: AdminSpecializationItem) => {
    setEditingSpec(spec);
    setEditSpecForm({
      name: spec.name,
      description: spec.description ?? '',
      icon: spec.icon ?? 'stethoscope',
      isActive: spec.isActive,
    });
  };

  const handleUpdateSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpec) return;
    setIsSaving(true);
    setError(null);
    try {
      await adminService.updateSpecialization(editingSpec.id, {
        name: editSpecForm.name,
        description: editSpecForm.description || null,
        icon: editSpecForm.icon || null,
        isActive: editSpecForm.isActive,
      });
      setEditingSpec(null);
      toast.success('Specialty updated');
      await loadAll();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Update failed');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeleteSpec = async () => {
    if (!deletingSpec) return;
    setIsDeletingSpec(true);
    setError(null);
    try {
      await adminService.deleteSpecialization(deletingSpec.id);
      setDeletingSpec(null);
      toast.success('Specialty removed');
      await loadAll();
      onMutated?.();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.getReadableMessage()
          : 'Unable to delete specialty';
      setError(msg);
      toast.error('Could not remove specialty', msg);
      setDeletingSpec(null);
    } finally {
      setIsDeletingSpec(false);
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      await adminService.createService({
        name: svcName,
        description: svcDesc || null,
        isActive: true,
      });
      setSvcName('');
      setSvcDesc('');
      toast.success('Catalog service added');
      await loadAll();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Create failed');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      await adminService.createClinic({
        name: clinicForm.name,
        address: clinicForm.address,
        city: clinicForm.city,
        state: clinicForm.state,
        postalCode: clinicForm.postalCode || null,
        phone: clinicForm.phone || null,
        isActive: true,
      });
      setClinicForm({ name: '', address: '', city: '', state: '', postalCode: '', phone: '' });
      toast.success('Clinic added');
      await loadAll();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Create failed');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl border border-border bg-muted/70 p-1">
        {(['specializations', 'services', 'clinics'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition',
              section === key
                ? 'bg-card text-navy shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {key === 'clinics' ? 'Hospitals & Clinics' : key}
          </button>
        ))}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {section === 'specializations' && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Active specialties automatically appear in <strong>Our Specialties</strong> on the
            homepage. Deactivate or remove a specialty to hide it from the public site.
          </p>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Add Specialty</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSpec} className="space-y-3">
                  <FormField label="Name" htmlFor="spec-name" required>
                    <Input
                      id="spec-name"
                      type="text"
                      required
                      minLength={2}
                      value={specName}
                      onChange={(e) => setSpecName(e.target.value)}
                      placeholder="e.g., Gynecology"
                    />
                  </FormField>
                  <FormField label="Icon" htmlFor="spec-icon">
                    <select
                      id="spec-icon"
                      value={specIcon}
                      onChange={(e) => setSpecIcon(e.target.value)}
                      className={SELECT_CLASSES}
                    >
                      {SPECIALTY_ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Description" htmlFor="spec-desc">
                    <Textarea
                      id="spec-desc"
                      rows={2}
                      value={specDesc}
                      onChange={(e) => setSpecDesc(e.target.value)}
                      placeholder="Short description shown on the homepage"
                    />
                  </FormField>
                  <Button type="submit" className="w-full" disabled={isSaving}>
                    <Plus className="h-4 w-4" />
                    <span>Add Specialty</span>
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="overflow-hidden lg:col-span-2">
              {isLoading ? (
                <div className="p-5">
                  <Skeleton className="h-40 w-full rounded-xl" />
                </div>
              ) : specializations.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Building2 className="h-5 w-5" />}
                    title="No specialties added yet"
                    description="Add a medical specialty using the form to show it on the homepage."
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Doctors</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {specializations.map((spec) => (
                      <TableRow key={spec.id}>
                        <TableCell>
                          <div className="font-medium text-navy">{spec.name}</div>
                          {spec.description && (
                            <div className="text-xs text-muted-foreground">{spec.description}</div>
                          )}
                        </TableCell>
                        <TableCell className="tabular-nums text-foreground">
                          {spec.doctorCount}
                        </TableCell>
                        <TableCell>
                          <Badge variant={spec.isActive ? 'success' : 'neutral'}>
                            {spec.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Edit ${spec.name}`}
                              className="h-7 px-2 text-xs"
                              onClick={() => openEditSpec(spec)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={() =>
                                void adminService
                                  .updateSpecialization(spec.id, { isActive: !spec.isActive })
                                  .then(() => {
                                    toast.success(
                                      spec.isActive
                                        ? 'Specialty hidden from homepage'
                                        : 'Specialty activated on homepage',
                                    );
                                    onMutated?.();
                                    return loadAll();
                                  })
                                  .catch((err) => {
                                    setError(
                                      err instanceof ApiClientError
                                        ? err.getReadableMessage()
                                        : 'Update failed',
                                    );
                                  })
                              }
                            >
                              {spec.isActive ? 'Deactivate' : 'Activate'}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Remove ${spec.name}`}
                              className="h-7 px-2 text-xs text-destructive hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setDeletingSpec(spec)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}

      {section === 'services' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Add Catalog Service</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateService} className="space-y-3">
                <FormField label="Service Name" htmlFor="cat-svc-name" required>
                  <Input
                    id="cat-svc-name"
                    type="text"
                    required
                    minLength={2}
                    value={svcName}
                    onChange={(e) => setSvcName(e.target.value)}
                    placeholder="e.g., ECG & Echo Screening"
                  />
                </FormField>
                <FormField label="Description" htmlFor="cat-svc-desc">
                  <Textarea
                    id="cat-svc-desc"
                    rows={2}
                    value={svcDesc}
                    onChange={(e) => setSvcDesc(e.target.value)}
                    placeholder="Service description (optional)"
                  />
                </FormField>
                <Button type="submit" className="w-full" disabled={isSaving}>
                  <Plus className="h-4 w-4" />
                  <span>Add Service</span>
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="overflow-hidden lg:col-span-2">
            {isLoading ? (
              <div className="p-5">
                <Skeleton className="h-40 w-full rounded-xl" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Service Name</TableHead>
                    <TableHead>Doctors Using</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {services.map((svc) => (
                    <TableRow key={svc.id}>
                      <TableCell>
                        <div className="font-medium text-navy">{svc.name}</div>
                        {svc.description && (
                          <div className="text-xs text-muted-foreground">{svc.description}</div>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums text-foreground">
                        {svc.doctorCount}
                      </TableCell>
                      <TableCell>
                        <Badge variant={svc.isActive ? 'success' : 'neutral'}>
                          {svc.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() =>
                            void adminService
                              .updateService(svc.id, { isActive: !svc.isActive })
                              .then(() => {
                                toast.success('Service updated');
                                return loadAll();
                              })
                          }
                        >
                          {svc.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {section === 'clinics' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Add Hospital / Clinic</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateClinic} className="space-y-3">
                <FormField label="Clinic / Hospital Name" htmlFor="clinic-name" required>
                  <Input
                    id="clinic-name"
                    type="text"
                    required
                    placeholder="Clinic or Hospital Name"
                    value={clinicForm.name}
                    onChange={(e) => setClinicForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </FormField>
                <FormField label="Street Address" htmlFor="clinic-addr" required>
                  <Input
                    id="clinic-addr"
                    type="text"
                    required
                    placeholder="Street Address"
                    value={clinicForm.address}
                    onChange={(e) => setClinicForm((f) => ({ ...f, address: e.target.value }))}
                  />
                </FormField>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="City" htmlFor="clinic-city" required>
                    <Input
                      id="clinic-city"
                      type="text"
                      required
                      placeholder="City"
                      value={clinicForm.city}
                      onChange={(e) => setClinicForm((f) => ({ ...f, city: e.target.value }))}
                    />
                  </FormField>
                  <FormField label="State" htmlFor="clinic-state" required>
                    <Input
                      id="clinic-state"
                      type="text"
                      required
                      placeholder="State"
                      value={clinicForm.state}
                      onChange={(e) => setClinicForm((f) => ({ ...f, state: e.target.value }))}
                    />
                  </FormField>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Postal Code" htmlFor="clinic-postal">
                    <Input
                      id="clinic-postal"
                      type="text"
                      placeholder="Postal Code"
                      value={clinicForm.postalCode}
                      onChange={(e) => setClinicForm((f) => ({ ...f, postalCode: e.target.value }))}
                    />
                  </FormField>
                  <FormField label="Phone" htmlFor="clinic-phone">
                    <Input
                      id="clinic-phone"
                      type="text"
                      placeholder="Phone"
                      value={clinicForm.phone}
                      onChange={(e) => setClinicForm((f) => ({ ...f, phone: e.target.value }))}
                    />
                  </FormField>
                </div>
                <Button type="submit" className="w-full" disabled={isSaving}>
                  <Plus className="h-4 w-4" />
                  <span>Add Clinic</span>
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="overflow-hidden lg:col-span-2">
            {isLoading ? (
              <div className="p-5">
                <Skeleton className="h-40 w-full rounded-xl" />
              </div>
            ) : clinics.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-5 w-5" />}
                title="No centralized clinics added yet"
                description="Add a clinic or hospital branch to manage verified locations."
                className="border-0"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Clinic / Hospital</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {clinics.map((clinic) => (
                    <TableRow key={clinic.id}>
                      <TableCell>
                        <div className="font-medium text-navy">{clinic.name}</div>
                        <div className="text-xs text-muted-foreground">{clinic.address}</div>
                      </TableCell>
                      <TableCell className="text-foreground">
                        {clinic.city}, {clinic.state}
                      </TableCell>
                      <TableCell>
                        <Badge variant={clinic.isActive ? 'success' : 'neutral'}>
                          {clinic.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() =>
                            void adminService
                              .updateClinic(clinic.id, { isActive: !clinic.isActive })
                              .then(() => {
                                toast.success('Clinic status updated');
                                return loadAll();
                              })
                          }
                        >
                          {clinic.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      <Dialog
        open={Boolean(editingSpec)}
        onOpenChange={(open) => {
          if (!open) setEditingSpec(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Specialty</DialogTitle>
            <DialogDescription>
              Updates reflect immediately in Our Specialties on the homepage.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateSpec} className="space-y-4">
            <FormField label="Name" htmlFor="edit-spec-name" required>
              <Input
                id="edit-spec-name"
                type="text"
                required
                minLength={2}
                value={editSpecForm.name}
                onChange={(e) => setEditSpecForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </FormField>
            <FormField label="Icon" htmlFor="edit-spec-icon">
              <select
                id="edit-spec-icon"
                value={editSpecForm.icon}
                onChange={(e) => setEditSpecForm((prev) => ({ ...prev, icon: e.target.value }))}
                className={SELECT_CLASSES}
              >
                {SPECIALTY_ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Description" htmlFor="edit-spec-desc">
              <Textarea
                id="edit-spec-desc"
                rows={3}
                value={editSpecForm.description}
                onChange={(e) =>
                  setEditSpecForm((prev) => ({ ...prev, description: e.target.value }))
                }
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingSpec(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deletingSpec)}
        onOpenChange={(open) => {
          if (!open) setDeletingSpec(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Specialty</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingSpec
                ? deletingSpec.doctorCount > 0
                  ? `"${deletingSpec.name}" is currently assigned to ${deletingSpec.doctorCount} doctor(s) and cannot be deleted. Please deactivate it instead to hide it from the homepage.`
                  : `Are you sure you want to permanently remove "${deletingSpec.name}"? It will be removed from the homepage and doctor catalog.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {deletingSpec && deletingSpec.doctorCount === 0 && (
              <AlertDialogAction
                onClick={() => void handleConfirmDeleteSpec()}
                disabled={isDeletingSpec}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isDeletingSpec ? 'Removing...' : 'Remove Specialty'}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
