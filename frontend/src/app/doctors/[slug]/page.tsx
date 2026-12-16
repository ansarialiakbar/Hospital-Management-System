'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { PublicDoctorDetail } from '@hms/shared';
import { DoctorPublicProfileView } from '@/components/doctor/DoctorPublicProfileView';
import { ApiClientError } from '@/lib/api-client';
import { doctorService } from '@/services/doctor.service';

export default function PublicDoctorDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? '';
  const [doctor, setDoctor] = useState<PublicDoctorDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setIsLoading(true);
    setError(null);
    void doctorService
      .getPublicDoctorBySlug(slug)
      .then(setDoctor)
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Doctor profile not found');
      })
      .finally(() => setIsLoading(false));
  }, [slug]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-bold text-teal-700">
            HMS Health
          </Link>
          <Link href="/doctors" className="text-sm font-medium text-teal-700 hover:underline">
            ← All Doctors
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10">
        {isLoading ? (
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ) : error || !doctor ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <h1 className="text-xl font-bold text-slate-900">Doctor Profile Unavailable</h1>
            <p className="mt-2 text-sm text-slate-600">
              {error ?? 'This doctor profile could not be found or is pending verification.'}
            </p>
            <Link
              href="/doctors"
              className="mt-5 inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Browse Verified Doctors
            </Link>
          </div>
        ) : (
          <DoctorPublicProfileView
            profile={{
              fullName: doctor.fullName,
              profilePhotoUrl: doctor.profilePhotoUrl,
              primarySpecialization: doctor.primarySpecialization,
              specializations: doctor.specializations,
              experienceYears: doctor.experienceYears,
              consultationFeePaise: doctor.consultationFeePaise,
              consultationDurationMins: doctor.consultationDurationMins,
              languagesSpoken: doctor.languagesSpoken,
              clinicName: doctor.clinicName,
              clinicAddress: doctor.clinicAddress,
              city: doctor.city,
              state: doctor.state,
              postalCode: doctor.postalCode,
              bio: doctor.bio,
              expertise: doctor.expertise,
              qualifications: doctor.qualifications,
              services: doctor.services,
              isAcceptingBookings: doctor.isAcceptingBookings,
            }}
          />
        )}
      </main>
    </div>
  );
}
