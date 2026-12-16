'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { DoctorFullProfile } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { DoctorPublicProfileView } from '@/components/doctor/DoctorPublicProfileView';
import { ApiClientError } from '@/lib/api-client';
import { doctorService } from '@/services/doctor.service';

export default function DoctorProfilePreviewPage() {
  const [profile, setProfile] = useState<DoctorFullProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void doctorService
      .getMyProfile()
      .then(setProfile)
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load profile preview');
      })
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title="Profile Preview"
        subtitle="See how patients view your credentials, clinic details, and services."
        actions={
          <Link
            href="/doctor/profile"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Edit Profile
          </Link>
        }
      >
        {isLoading ? (
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            {error}
          </div>
        ) : profile ? (
          <div className="space-y-4">
            {profile.approvalStatus !== 'APPROVED' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                Preview Mode: Your profile status is currently <strong>{profile.approvalStatus}</strong>.
                It will become publicly searchable at{' '}
                <span className="font-mono">/doctors/{profile.slug}</span> once approved by an
                administrator.
              </div>
            )}

            <DoctorPublicProfileView
              isPreview
              profile={{
                fullName: profile.fullName,
                profilePhotoUrl: profile.profilePhotoUrl,
                primarySpecialization:
                  profile.specializations.find((s) => s.isPrimary)?.name ??
                  profile.specializations[0]?.name ??
                  null,
                specializations: profile.specializations.map((s) => s.name),
                experienceYears: profile.experienceYears,
                consultationFeePaise: profile.consultationFeePaise,
                consultationDurationMins: profile.consultationDurationMins,
                languagesSpoken: profile.languagesSpoken,
                clinicName: profile.clinicName,
                clinicAddress: profile.clinicAddress,
                city: profile.city,
                state: profile.state,
                postalCode: profile.postalCode,
                bio: profile.bio,
                expertise: profile.expertise,
                qualifications: profile.qualifications,
                services: profile.services.filter((s) => s.isActive),
                isAcceptingBookings: profile.isAcceptingBookings,
              }}
            />
          </div>
        ) : null}
      </PortalShell>
    </AuthGuard>
  );
}
