'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  AdminCatalogServiceItem,
  AdminClinicItem,
  AdminSpecializationItem,
} from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import { adminService } from '@/services/admin.service';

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
        isActive: true,
      });
      setSpecName('');
      setSpecDesc('');
      toast.success('Specialization added');
      await loadAll();
      onMutated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Create failed');
    } finally {
      setIsSaving(false);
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
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
        {(['specializations', 'services', 'clinics'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold capitalize ${
              section === key ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {key === 'clinics' ? 'Hospitals & Clinics' : key}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {section === 'specializations' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateSpec}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h3 className="text-sm font-bold text-slate-900">Add Specialization</h3>
            <input
              type="text"
              required
              minLength={2}
              value={specName}
              onChange={(e) => setSpecName(e.target.value)}
              placeholder="e.g., Endocrinology"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={specDesc}
              onChange={(e) => setSpecDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              Add Specialization
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
            {isLoading ? (
              <div className="p-6 text-sm text-slate-500">Loading specializations...</div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Doctors</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {specializations.map((spec) => (
                    <tr key={spec.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{spec.name}</div>
                        {spec.description && (
                          <div className="text-xs text-slate-500">{spec.description}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{spec.doctorCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            spec.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {spec.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void adminService
                              .updateSpecialization(spec.id, { isActive: !spec.isActive })
                              .then(() => {
                                toast.success('Specialization updated');
                                return loadAll();
                              })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {spec.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {section === 'services' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateService}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h3 className="text-sm font-bold text-slate-900">Add Catalog Service</h3>
            <input
              type="text"
              required
              minLength={2}
              value={svcName}
              onChange={(e) => setSvcName(e.target.value)}
              placeholder="e.g., ECG & Echo Screening"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={svcDesc}
              onChange={(e) => setSvcDesc(e.target.value)}
              placeholder="Service description (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              Add Service
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
            {isLoading ? (
              <div className="p-6 text-sm text-slate-500">Loading services...</div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Service Name</th>
                    <th className="px-4 py-3">Doctors Using</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {services.map((svc) => (
                    <tr key={svc.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{svc.name}</div>
                        {svc.description && (
                          <div className="text-xs text-slate-500">{svc.description}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{svc.doctorCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            svc.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {svc.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void adminService
                              .updateService(svc.id, { isActive: !svc.isActive })
                              .then(() => {
                                toast.success('Service updated');
                                return loadAll();
                              })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {svc.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {section === 'clinics' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateClinic}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h3 className="text-sm font-bold text-slate-900">Add Hospital / Clinic</h3>
            <input
              type="text"
              required
              placeholder="Clinic or Hospital Name"
              value={clinicForm.name}
              onChange={(e) => setClinicForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Street Address"
              value={clinicForm.address}
              onChange={(e) => setClinicForm((f) => ({ ...f, address: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="City"
                value={clinicForm.city}
                onChange={(e) => setClinicForm((f) => ({ ...f, city: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="State"
                value={clinicForm.state}
                onChange={(e) => setClinicForm((f) => ({ ...f, state: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Postal Code"
                value={clinicForm.postalCode}
                onChange={(e) => setClinicForm((f) => ({ ...f, postalCode: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Phone"
                value={clinicForm.phone}
                onChange={(e) => setClinicForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              Add Clinic
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
            {isLoading ? (
              <div className="p-6 text-sm text-slate-500">Loading clinics...</div>
            ) : clinics.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No centralized clinics added yet.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Clinic / Hospital</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {clinics.map((clinic) => (
                    <tr key={clinic.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{clinic.name}</div>
                        <div className="text-xs text-slate-500">{clinic.address}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {clinic.city}, {clinic.state}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            clinic.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {clinic.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void adminService
                              .updateClinic(clinic.id, { isActive: !clinic.isActive })
                              .then(() => {
                                toast.success('Clinic status updated');
                                return loadAll();
                              })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {clinic.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
