'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Trash2 } from 'lucide-react';
import type { DoctorCatalogData, DoctorFullProfile } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError } from '@/lib/api-client';
import { formatCurrencyFromPaise } from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

export default function DoctorProfileManagementPage() {
  const toast = useToast();
  const [profile, setProfile] = useState<DoctorFullProfile | null>(null);
  const [catalog, setCatalog] = useState<DoctorCatalogData>({ specializations: [], services: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Core profile form state
  const [fullName, setFullName] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [bio, setBio] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [feeRupees, setFeeRupees] = useState('0');
  const [durationMins, setDurationMins] = useState('15');
  const [clinicName, setClinicName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [isAcceptingBookings, setIsAcceptingBookings] = useState(true);
  const [languages, setLanguages] = useState<string[]>(['English']);
  const [newLanguage, setNewLanguage] = useState('');
  const [expertise, setExpertise] = useState<string[]>([]);
  const [newExpertise, setNewExpertise] = useState('');
  const [isSavingCore, setIsSavingCore] = useState(false);

  // Specializations form state
  const [primarySpecId, setPrimarySpecId] = useState('');
  const [secondarySpecIds, setSecondarySpecIds] = useState<string[]>([]);
  const [isSavingSpecs, setIsSavingSpecs] = useState(false);

  // Qualification add state
  const [degree, setDegree] = useState('');
  const [institution, setInstitution] = useState('');
  const [yearCompleted, setYearCompleted] = useState('');
  const [isAddingQual, setIsAddingQual] = useState(false);

  // Service add state
  const [serviceName, setServiceName] = useState('');
  const [catalogServiceId, setCatalogServiceId] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [serviceDuration, setServiceDuration] = useState('');
  const [serviceFeeRupees, setServiceFeeRupees] = useState('');
  const [isAddingService, setIsAddingService] = useState(false);

  const hydrateForm = useCallback((doc: DoctorFullProfile) => {
    setProfile(doc);
    setFullName(doc.fullName);
    setProfilePhotoUrl(doc.profilePhotoUrl ?? '');
    setBio(doc.bio ?? '');
    setExperienceYears(String(doc.experienceYears));
    setFeeRupees(String(Math.round(doc.consultationFeePaise / 100)));
    setDurationMins(String(doc.consultationDurationMins));
    setClinicName(doc.clinicName);
    setClinicAddress(doc.clinicAddress);
    setCity(doc.city);
    setStateName(doc.state);
    setPostalCode(doc.postalCode ?? '');
    setTimezone(doc.timezone);
    setIsAcceptingBookings(doc.isAcceptingBookings);
    setLanguages(doc.languagesSpoken.length > 0 ? doc.languagesSpoken : ['English']);
    setExpertise(doc.expertise);

    const primary = doc.specializations.find((s) => s.isPrimary);
    setPrimarySpecId(primary?.specializationId ?? '');
    setSecondarySpecIds(
      doc.specializations.filter((s) => !s.isPrimary).map((s) => s.specializationId),
    );
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [doc, cat] = await Promise.all([
        doctorService.getMyProfile(),
        doctorService.getCatalog(),
      ]);
      setCatalog(cat);
      hydrateForm(doc);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctor profile');
    } finally {
      setIsLoading(false);
    }
  }, [hydrateForm]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddLanguage = () => {
    const val = newLanguage.trim();
    if (!val || languages.includes(val)) return;
    setLanguages((prev) => [...prev, val]);
    setNewLanguage('');
  };

  const handleAddExpertise = () => {
    const val = newExpertise.trim();
    if (!val || expertise.includes(val)) return;
    setExpertise((prev) => [...prev, val]);
    setNewExpertise('');
  };

  const handleSaveCoreProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    setIsSavingCore(true);
    try {
      const updated = await doctorService.updateMyProfile({
        fullName,
        profilePhotoUrl: profilePhotoUrl.trim() || null,
        bio: bio.trim() || null,
        experienceYears: Number(experienceYears || 0),
        consultationFeePaise: Math.max(0, Math.round(Number(feeRupees || 0) * 100)),
        consultationDurationMins: Number(durationMins || 15),
        languagesSpoken: languages.length > 0 ? languages : ['English'],
        expertise,
        clinicName,
        clinicAddress,
        city,
        state: stateName,
        postalCode: postalCode.trim() || null,
        timezone,
        isAcceptingBookings,
      });
      hydrateForm(updated);
      setBanner('Doctor profile details saved.');
      toast.success('Doctor profile saved');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.getReadableMessage() : 'Failed to save profile details';
      setError(msg);
      toast.error('Save failed', msg);
    } finally {
      setIsSavingCore(false);
    }
  };

  const handleSaveSpecializations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primarySpecId) {
      setError('Please select a primary specialization.');
      return;
    }
    setError(null);
    setBanner(null);
    setIsSavingSpecs(true);
    try {
      const updatedSpecs = await doctorService.syncSpecializations({
        primarySpecializationId: primarySpecId,
        secondarySpecializationIds: secondarySpecIds.filter((id) => id !== primarySpecId),
      });
      setProfile((prev) => (prev ? { ...prev, specializations: updatedSpecs } : prev));
      setBanner('Specializations updated.');
      toast.success('Specializations updated');
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.getReadableMessage()
          : 'Failed to update specializations';
      setError(msg);
      toast.error('Update failed', msg);
    } finally {
      setIsSavingSpecs(false);
    }
  };

  const handleAddQualification = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    setIsAddingQual(true);
    try {
      const created = await doctorService.addQualification({
        degree,
        institution,
        yearCompleted: yearCompleted ? Number(yearCompleted) : null,
      });
      setProfile((prev) =>
        prev ? { ...prev, qualifications: [created, ...prev.qualifications] } : prev,
      );
      setDegree('');
      setInstitution('');
      setYearCompleted('');
      setBanner('Qualification added.');
      toast.success('Qualification added');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.getReadableMessage() : 'Failed to add qualification';
      setError(msg);
      toast.error('Could not add qualification', msg);
    } finally {
      setIsAddingQual(false);
    }
  };

  const handleDeleteQualification = async (qualificationId: string) => {
    setError(null);
    try {
      await doctorService.deleteQualification(qualificationId);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              qualifications: prev.qualifications.filter((q) => q.id !== qualificationId),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to remove qualification');
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    setIsAddingService(true);
    try {
      const created = await doctorService.createService({
        catalogServiceId: catalogServiceId || null,
        name: serviceName,
        description: serviceDescription.trim() || null,
        durationMins: serviceDuration ? Number(serviceDuration) : null,
        feePaise: serviceFeeRupees ? Math.round(Number(serviceFeeRupees) * 100) : null,
        isActive: true,
      });
      setProfile((prev) => (prev ? { ...prev, services: [...prev.services, created] } : prev));
      setCatalogServiceId('');
      setServiceName('');
      setServiceDescription('');
      setServiceDuration('');
      setServiceFeeRupees('');
      setBanner('Service added.');
      toast.success('Service added');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.getReadableMessage() : 'Failed to add service';
      setError(msg);
      toast.error('Could not add service', msg);
    } finally {
      setIsAddingService(false);
    }
  };

  const handleToggleService = async (serviceId: string, isActive: boolean) => {
    setError(null);
    try {
      const updated = await doctorService.updateService(serviceId, { isActive: !isActive });
      setProfile((prev) =>
        prev
          ? { ...prev, services: prev.services.map((s) => (s.id === serviceId ? updated : s)) }
          : prev,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update service');
    }
  };

  const handleDeleteService = async (serviceId: string) => {
    setError(null);
    try {
      await doctorService.deleteService(serviceId);
      setProfile((prev) =>
        prev ? { ...prev, services: prev.services.filter((s) => s.id !== serviceId) } : prev,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to remove service');
    }
  };

  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title="Doctor Profile Management"
        subtitle="Update your credentials, specializations, consultation fees, clinic details, and services."
        actions={
          <Link
            href="/doctor/preview"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Preview Public Profile
          </Link>
        }
      >
        {banner && (
          <div className="mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
            {banner}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ) : (
          <div className="space-y-8">
            {/* 1. Core Profile, Expertise, Languages & Clinic */}
            <form
              onSubmit={handleSaveCoreProfile}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-slate-900">
                Basic, Practice &amp; Clinic Details
              </h2>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Profile Photo URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={profilePhotoUrl}
                    onChange={(e) => setProfilePhotoUrl(e.target.value)}
                    placeholder="https://example.com/doctor-photo.jpg"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Experience (Years)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    required
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Consultation Fee (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={feeRupees}
                    onChange={(e) => setFeeRupees(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Consultation Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    required
                    value={durationMins}
                    onChange={(e) => setDurationMins(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Timezone</label>
                  <input
                    type="text"
                    required
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Hospital / Clinic Name
                  </label>
                  <input
                    type="text"
                    required
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Clinic Address</label>
                  <input
                    type="text"
                    required
                    value={clinicAddress}
                    onChange={(e) => setClinicAddress(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">State</label>
                  <input
                    type="text"
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Postal Code</label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isAcceptingBookings}
                      onChange={(e) => setIsAcceptingBookings(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700"
                    />
                    Currently accepting new appointment bookings
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">Biography</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share your clinical background and patient care philosophy..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Languages Spoken */}
              <div className="mt-6 border-t border-slate-100 pt-5">
                <label className="block text-sm font-medium text-slate-700">
                  Languages Spoken
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {languages.map((lang) => (
                    <span
                      key={lang}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-800"
                    >
                      {lang}
                      {languages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLanguages((prev) => prev.filter((l) => l !== lang))}
                          className="text-slate-500 hover:text-rose-600"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex max-w-sm gap-2">
                  <input
                    type="text"
                    value={newLanguage}
                    onChange={(e) => setNewLanguage(e.target.value)}
                    placeholder="e.g., Hindi, Kannada"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleAddLanguage}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Expertise & Areas of Treatment */}
              <div className="mt-6 border-t border-slate-100 pt-5">
                <label className="block text-sm font-medium text-slate-700">
                  Expertise &amp; Areas of Treatment
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {expertise.length === 0 ? (
                    <span className="text-xs text-slate-500">No treatment areas added yet.</span>
                  ) : (
                    expertise.map((area) => (
                      <span
                        key={area}
                        className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800"
                      >
                        {area}
                        <button
                          type="button"
                          onClick={() => setExpertise((prev) => prev.filter((a) => a !== area))}
                          className="text-teal-700 hover:text-rose-600"
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>
                <div className="mt-2 flex max-w-md gap-2">
                  <input
                    type="text"
                    value={newExpertise}
                    onChange={(e) => setNewExpertise(e.target.value)}
                    placeholder="e.g., Hypertension Management, ECG Evaluation"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleAddExpertise}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="mt-6">
                <button
                  type="submit"
                  disabled={isSavingCore}
                  className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {isSavingCore ? 'Saving...' : 'Save Core Profile'}
                </button>
              </div>
            </form>

            {/* 2. Specializations */}
            <form
              onSubmit={handleSaveSpecializations}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-slate-900">Medical Specializations</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Primary Specialization
                  </label>
                  <select
                    required
                    value={primarySpecId}
                    onChange={(e) => setPrimarySpecId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select primary specialization</option>
                    {catalog.specializations.map((spec) => (
                      <option key={spec.id} value={spec.id}>
                        {spec.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Additional Specializations
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {catalog.specializations
                      .filter((spec) => spec.id !== primarySpecId)
                      .map((spec) => {
                        const checked = secondarySpecIds.includes(spec.id);
                        return (
                          <label key={spec.id} className="inline-flex items-center gap-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSecondarySpecIds((prev) => [...prev, spec.id]);
                                } else {
                                  setSecondarySpecIds((prev) => prev.filter((id) => id !== spec.id));
                                }
                              }}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                            />
                            {spec.name}
                          </label>
                        );
                      })}
                  </div>
                </div>
              </div>
              <div className="mt-4">
                <button
                  type="submit"
                  disabled={isSavingSpecs}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {isSavingSpecs ? 'Updating...' : 'Save Specializations'}
                </button>
              </div>
            </form>

            {/* 3. Qualifications & Degrees */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">Qualifications &amp; Degrees</h2>
              <form onSubmit={handleAddQualification} className="mt-4 grid gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={degree}
                  onChange={(e) => setDegree(e.target.value)}
                  placeholder="Degree (e.g., MBBS, MD)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Institution (e.g., AIIMS)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1950}
                    max={2100}
                    value={yearCompleted}
                    onChange={(e) => setYearCompleted(e.target.value)}
                    placeholder="Year"
                    className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={isAddingQual}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </form>

              <div className="mt-4 space-y-2">
                {!profile || profile.qualifications.length === 0 ? (
                  <p className="text-sm text-slate-500">No qualifications added yet.</p>
                ) : (
                  profile.qualifications.map((q) => (
                    <div
                      key={q.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{q.degree}</span>
                        <span className="text-slate-600">
                          {' '}
                          — {q.institution}
                          {q.yearCompleted ? ` (${q.yearCompleted})` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteQualification(q.id)}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label={`Remove ${q.degree}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* 4. Services Offered */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">Services Offered</h2>
              <form onSubmit={handleAddService} className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Standard Service Template (Optional)
                  </label>
                  <select
                    value={catalogServiceId}
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      setCatalogServiceId(selectedId);
                      const found = catalog.services.find((s) => s.id === selectedId);
                      if (found && !serviceName) {
                        setServiceName(found.name);
                        setServiceDescription(found.description ?? '');
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Custom service</option>
                    {catalog.services.map((svc) => (
                      <option key={svc.id} value={svc.id}>
                        {svc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Service Name</label>
                  <input
                    type="text"
                    required
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    placeholder="e.g., Cardiac Health Checkup"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Duration Override (Mins, Optional)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={serviceDuration}
                    onChange={(e) => setServiceDuration(e.target.value)}
                    placeholder="Uses default if blank"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Fee Override (INR, Optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={serviceFeeRupees}
                    onChange={(e) => setServiceFeeRupees(e.target.value)}
                    placeholder="Uses base fee if blank"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600">Description</label>
                  <input
                    type="text"
                    value={serviceDescription}
                    onChange={(e) => setServiceDescription(e.target.value)}
                    placeholder="Brief description of what is included"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isAddingService}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isAddingService ? 'Adding...' : 'Add Service'}
                  </button>
                </div>
              </form>

              <div className="mt-5 space-y-2">
                {!profile || profile.services.length === 0 ? (
                  <p className="text-sm text-slate-500">No services added yet.</p>
                ) : (
                  profile.services.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{svc.name}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              svc.isActive
                                ? 'bg-teal-50 text-teal-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {svc.isActive ? 'Active' : 'Hidden'}
                          </span>
                        </div>
                        {svc.description && (
                          <p className="text-xs text-slate-600">{svc.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-slate-800">
                          {formatCurrencyFromPaise(svc.feePaise ?? profile.consultationFeePaise)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleToggleService(svc.id, svc.isActive)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {svc.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteService(svc.id)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`Remove ${svc.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
