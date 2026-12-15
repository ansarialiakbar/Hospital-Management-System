'use client';

import React, { useEffect, useState } from 'react';
import type { DoctorProfile } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { ApiClientError } from '@/lib/api-client';
import { doctorService } from '@/services/doctor.service';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'border-amber-200 bg-amber-50 text-amber-800',
  APPROVED: 'border-teal-200 bg-teal-50 text-teal-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-800',
  SUSPENDED: 'border-red-200 bg-red-50 text-red-800',
};

export default function DoctorPortalPage() {
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [feeRupees, setFeeRupees] = useState('0');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void doctorService
      .getMyProfile()
      .then((data) => {
        setDoctor(data);
        setFullName(data.fullName);
        setBio(data.bio ?? '');
        setClinicName(data.clinicName);
        setClinicAddress(data.clinicAddress);
        setCity(data.city);
        setStateName(data.state);
        setFeeRupees(String(Math.round(data.consultationFeePaise / 100)));
      })
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load doctor profile');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setIsSaving(true);
    try {
      const updated = await doctorService.updateMyProfile({
        fullName,
        bio: bio || null,
        clinicName,
        clinicAddress,
        city,
        state: stateName,
        consultationFeePaise: Math.max(0, Math.round(Number(feeRupees || 0) * 100)),
      });
      setDoctor(updated);
      setMessage('Doctor profile updated successfully.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update doctor profile');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title="Doctor Portal"
        subtitle="Manage your clinic details, profile setup, and account verification status."
      >
        {isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Loading doctor profile...
          </div>
        ) : (
          <div className="space-y-6">
            {doctor && (
              <div
                className={`rounded-xl border px-5 py-4 text-sm ${
                  STATUS_STYLES[doctor.approvalStatus] ?? 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <div className="font-semibold">Account Approval Status: {doctor.approvalStatus}</div>
                {doctor.approvalStatus === 'PENDING' && (
                  <p className="mt-1">
                    Your profile is under administrator review. You can complete your profile setup
                    while awaiting approval.
                  </p>
                )}
                {doctor.rejectionReason && (
                  <p className="mt-1">Reviewer note: {doctor.rejectionReason}</p>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">Doctor Profile Setup</h2>

              {message && (
                <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
                  {message}
                </div>
              )}
              {error && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSave} className="mt-6 grid gap-4 sm:grid-cols-2">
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
                  <label className="block text-sm font-medium text-slate-700">Clinic Name</label>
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
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">Biography</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    {isSaving ? 'Saving...' : 'Save Doctor Profile'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
