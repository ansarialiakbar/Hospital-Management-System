'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Eye, Plus, Trash2 } from 'lucide-react';
import type { DoctorCatalogData, DoctorFullProfile } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { ProfilePhotoUpload } from '@/components/doctor/ProfilePhotoUpload';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError } from '@/lib/api-client';
import { formatCurrencyFromPaise } from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

const UNSET_VALUE = '__UNSET__';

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
          <Button asChild variant="outline" size="sm">
            <Link href="/doctor/preview">
              <Eye className="h-4 w-4" />
              <span>Preview Public Profile</span>
            </Link>
          </Button>
        }
      >
        {banner && (
          <Alert variant="success" className="mb-4">
            <AlertDescription>{banner}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Basic, Practice &amp; Clinic Details</CardTitle>
                <CardDescription>
                  Information shown to patients on the directory and appointment review pages.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveCoreProfile} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Full Name" htmlFor="doc-full-name" required>
                      <Input
                        id="doc-full-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Profile Photo (Optional)" htmlFor="doc-photo-upload">
                      <ProfilePhotoUpload
                        id="doc-photo-upload"
                        doctorName={fullName}
                        value={profilePhotoUrl}
                        onChange={setProfilePhotoUrl}
                        onError={(msg) => toast.error('Photo upload failed', msg)}
                      />
                    </FormField>

                    <FormField label="Experience (Years)" htmlFor="doc-exp" required>
                      <Input
                        id="doc-exp"
                        type="number"
                        min={0}
                        max={80}
                        required
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Consultation Fee (INR)" htmlFor="doc-fee" required>
                      <Input
                        id="doc-fee"
                        type="number"
                        min={0}
                        required
                        value={feeRupees}
                        onChange={(e) => setFeeRupees(e.target.value)}
                      />
                    </FormField>

                    <FormField
                      label="Consultation Duration (Minutes)"
                      htmlFor="doc-duration"
                      required
                    >
                      <Input
                        id="doc-duration"
                        type="number"
                        min={5}
                        max={180}
                        required
                        value={durationMins}
                        onChange={(e) => setDurationMins(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Timezone" htmlFor="doc-timezone" required>
                      <Input
                        id="doc-timezone"
                        type="text"
                        required
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Hospital / Clinic Name" htmlFor="doc-clinic-name" required>
                      <Input
                        id="doc-clinic-name"
                        type="text"
                        required
                        value={clinicName}
                        onChange={(e) => setClinicName(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Clinic Address" htmlFor="doc-clinic-addr" required>
                      <Input
                        id="doc-clinic-addr"
                        type="text"
                        required
                        value={clinicAddress}
                        onChange={(e) => setClinicAddress(e.target.value)}
                      />
                    </FormField>

                    <FormField label="City" htmlFor="doc-city" required>
                      <Input
                        id="doc-city"
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                      />
                    </FormField>

                    <FormField label="State" htmlFor="doc-state" required>
                      <Input
                        id="doc-state"
                        type="text"
                        required
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                      />
                    </FormField>

                    <FormField label="Postal Code" htmlFor="doc-postal">
                      <Input
                        id="doc-postal"
                        type="text"
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                      />
                    </FormField>

                    <div className="flex items-end pb-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                        <Checkbox
                          checked={isAcceptingBookings}
                          onCheckedChange={(checked) => setIsAcceptingBookings(checked === true)}
                        />
                        <span>Currently accepting new appointment bookings</span>
                      </label>
                    </div>

                    <FormField label="Biography" htmlFor="doc-bio" className="sm:col-span-2">
                      <Textarea
                        id="doc-bio"
                        rows={3}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Share your clinical background and patient care philosophy..."
                      />
                    </FormField>
                  </div>

                  <Separator />

                  <div>
                    <div className="text-sm font-medium text-foreground">Languages Spoken</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {languages.map((lang) => (
                        <Badge key={lang} variant="neutral" className="gap-1.5 py-1">
                          <span>{lang}</span>
                          {languages.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setLanguages((prev) => prev.filter((l) => l !== lang))
                              }
                              className="text-muted-foreground hover:text-destructive"
                            >
                              ×
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                    <div className="mt-2.5 flex max-w-sm gap-2">
                      <Input
                        type="text"
                        value={newLanguage}
                        onChange={(e) => setNewLanguage(e.target.value)}
                        placeholder="e.g., Hindi, Kannada"
                      />
                      <Button type="button" variant="outline" size="sm" onClick={handleAddLanguage}>
                        Add
                      </Button>
                    </div>
                  </div>

                  <Separator />

                  <div>
                    <div className="text-sm font-medium text-foreground">
                      Expertise &amp; Areas of Treatment
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {expertise.length === 0 ? (
                        <span className="text-xs text-muted-foreground">
                          No treatment areas added yet.
                        </span>
                      ) : (
                        expertise.map((area) => (
                          <Badge key={area} variant="teal" className="gap-1.5 py-1">
                            <span>{area}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpertise((prev) => prev.filter((a) => a !== area))
                              }
                              className="text-primary hover:text-destructive"
                            >
                              ×
                            </button>
                          </Badge>
                        ))
                      )}
                    </div>
                    <div className="mt-2.5 flex max-w-md gap-2">
                      <Input
                        type="text"
                        value={newExpertise}
                        onChange={(e) => setNewExpertise(e.target.value)}
                        placeholder="e.g., Hypertension Management, ECG Evaluation"
                      />
                      <Button type="button" variant="outline" size="sm" onClick={handleAddExpertise}>
                        Add
                      </Button>
                    </div>
                  </div>

                  <div>
                    <Button type="submit" disabled={isSavingCore}>
                      {isSavingCore ? 'Saving...' : 'Save Core Profile'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Medical Specializations</CardTitle>
                <CardDescription>
                  Select your primary specialty and optional secondary disciplines.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveSpecializations} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Primary Specialization" htmlFor="doc-primary-spec" required>
                      <Select
                        value={primarySpecId || UNSET_VALUE}
                        onValueChange={(val) => setPrimarySpecId(val === UNSET_VALUE ? '' : val)}
                      >
                        <SelectTrigger id="doc-primary-spec">
                          <SelectValue placeholder="Select primary specialization" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={UNSET_VALUE}>Select primary specialization</SelectItem>
                          {catalog.specializations.map((spec) => (
                            <SelectItem key={spec.id} value={spec.id}>
                              {spec.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>

                    <div>
                      <div className="text-sm font-medium text-foreground">
                        Additional Specializations
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                        {catalog.specializations
                          .filter((spec) => spec.id !== primarySpecId)
                          .map((spec) => {
                            const checked = secondarySpecIds.includes(spec.id);
                            return (
                              <label
                                key={spec.id}
                                className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground"
                              >
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(isChecked) => {
                                    if (isChecked === true) {
                                      setSecondarySpecIds((prev) => [...prev, spec.id]);
                                    } else {
                                      setSecondarySpecIds((prev) =>
                                        prev.filter((id) => id !== spec.id),
                                      );
                                    }
                                  }}
                                />
                                <span>{spec.name}</span>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                  <Button type="submit" disabled={isSavingSpecs}>
                    {isSavingSpecs ? 'Updating...' : 'Save Specializations'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Qualifications &amp; Degrees</CardTitle>
                <CardDescription>
                  Verified academic degrees displayed on your public profile.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddQualification} className="grid gap-3 sm:grid-cols-4">
                  <Input
                    type="text"
                    required
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    placeholder="Degree (e.g., MBBS, MD)"
                  />
                  <Input
                    type="text"
                    required
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Institution (e.g., AIIMS)"
                    className="sm:col-span-2"
                  />
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      min={1950}
                      max={2100}
                      value={yearCompleted}
                      onChange={(e) => setYearCompleted(e.target.value)}
                      placeholder="Year"
                      className="w-24"
                    />
                    <Button type="submit" size="sm" disabled={isAddingQual}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </Button>
                  </div>
                </form>

                <div className="mt-4 space-y-2">
                  {!profile || profile.qualifications.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No qualifications added yet.</p>
                  ) : (
                    profile.qualifications.map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between rounded-xl border border-border px-4 py-3 text-sm"
                      >
                        <div>
                          <span className="font-semibold text-navy">{q.degree}</span>
                          <span className="text-muted-foreground">
                            {' '}
                            — {q.institution}
                            {q.yearCompleted ? ` (${q.yearCompleted})` : ''}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => void handleDeleteQualification(q.id)}
                          aria-label={`Remove ${q.degree}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Services Offered</CardTitle>
                <CardDescription>
                  Create consultation packages with optional fee and duration overrides.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddService} className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Standard Service Template (Optional)" htmlFor="svc-template">
                    <Select
                      value={catalogServiceId || UNSET_VALUE}
                      onValueChange={(val) => {
                        const selectedId = val === UNSET_VALUE ? '' : val;
                        setCatalogServiceId(selectedId);
                        const found = catalog.services.find((s) => s.id === selectedId);
                        if (found && !serviceName) {
                          setServiceName(found.name);
                          setServiceDescription(found.description ?? '');
                        }
                      }}
                    >
                      <SelectTrigger id="svc-template">
                        <SelectValue placeholder="Custom service" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={UNSET_VALUE}>Custom service</SelectItem>
                        {catalog.services.map((svc) => (
                          <SelectItem key={svc.id} value={svc.id}>
                            {svc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="Service Name" htmlFor="svc-name" required>
                    <Input
                      id="svc-name"
                      type="text"
                      required
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      placeholder="e.g., Cardiac Health Checkup"
                    />
                  </FormField>

                  <FormField label="Duration Override (Mins, Optional)" htmlFor="svc-duration">
                    <Input
                      id="svc-duration"
                      type="number"
                      min={5}
                      max={180}
                      value={serviceDuration}
                      onChange={(e) => setServiceDuration(e.target.value)}
                      placeholder="Uses default if blank"
                    />
                  </FormField>

                  <FormField label="Fee Override (INR, Optional)" htmlFor="svc-fee">
                    <Input
                      id="svc-fee"
                      type="number"
                      min={0}
                      value={serviceFeeRupees}
                      onChange={(e) => setServiceFeeRupees(e.target.value)}
                      placeholder="Uses base fee if blank"
                    />
                  </FormField>

                  <FormField label="Description" htmlFor="svc-desc" className="sm:col-span-2">
                    <Input
                      id="svc-desc"
                      type="text"
                      value={serviceDescription}
                      onChange={(e) => setServiceDescription(e.target.value)}
                      placeholder="Brief description of what is included"
                    />
                  </FormField>

                  <div className="sm:col-span-2">
                    <Button type="submit" size="sm" disabled={isAddingService}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>{isAddingService ? 'Adding...' : 'Add Service'}</span>
                    </Button>
                  </div>
                </form>

                <Separator className="my-5" />

                <div className="space-y-2">
                  {!profile || profile.services.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No services added yet.</p>
                  ) : (
                    profile.services.map((svc) => (
                      <div
                        key={svc.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-navy">{svc.name}</span>
                            <Badge variant={svc.isActive ? 'teal' : 'neutral'}>
                              {svc.isActive ? 'Active' : 'Hidden'}
                            </Badge>
                          </div>
                          {svc.description && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {svc.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-semibold tabular-nums text-navy">
                            {formatCurrencyFromPaise(
                              svc.feePaise ?? profile.consultationFeePaise,
                            )}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => void handleToggleService(svc.id, svc.isActive)}
                          >
                            {svc.isActive ? 'Disable' : 'Enable'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDeleteService(svc.id)}
                            aria-label={`Remove ${svc.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
