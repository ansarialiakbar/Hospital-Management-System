'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Eye, Info } from 'lucide-react';
import type { DoctorFullProfile } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { DoctorPublicProfileView } from '@/components/doctor/DoctorPublicProfileView';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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
          <Button asChild size="sm">
            <Link href="/doctor/profile">
              <Eye className="h-4 w-4" />
              <span>Edit Profile</span>
            </Link>
          </Button>
        }
      >
        {isLoading ? (
          <Skeleton className="h-72 w-full rounded-xl" />
        ) : error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : profile ? (
          <div className="space-y-4">
            {profile.approvalStatus !== 'APPROVED' && (
              <Alert variant="warning" className="text-xs">
                <Info className="h-4 w-4" />
                <AlertDescription className="text-xs">
                  Preview Mode: Your profile status is currently{' '}
                  <strong>{profile.approvalStatus}</strong>. It will become publicly searchable at{' '}
                  <span className="font-mono">/doctors/{profile.slug}</span> once approved by an
                  administrator.
                </AlertDescription>
              </Alert>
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
