'use client';

import React, { useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  Stethoscope,
} from 'lucide-react';
import type { DoctorQualificationItem, DoctorServiceItem } from '@hms/shared';
import { formatCurrencyFromPaise } from '@/lib/format';

export interface DoctorProfileViewModel {
  fullName: string;
  profilePhotoUrl: string | null;
  primarySpecialization: string | null;
  specializations: string[];
  experienceYears: number;
  consultationFeePaise: number;
  consultationDurationMins: number;
  languagesSpoken: string[];
  clinicName: string;
  clinicAddress: string;
  city: string;
  state: string;
  postalCode: string | null;
  bio: string | null;
  expertise: string[];
  qualifications: DoctorQualificationItem[];
  services: DoctorServiceItem[];
  isAcceptingBookings: boolean;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function DoctorPublicProfileView({
  profile,
  isPreview = false,
}: {
  profile: DoctorProfileViewModel;
  isPreview?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-5">
            {profile.profilePhotoUrl && !imgFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.profilePhotoUrl}
                alt={profile.fullName}
                onError={() => setImgFailed(true)}
                className="h-24 w-24 shrink-0 rounded-2xl border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-teal-100 text-2xl font-bold text-teal-800">
                {getInitials(profile.fullName)}
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold text-slate-900">{profile.fullName}</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isPreview ? 'Profile Preview' : 'Verified Doctor'}
                </span>
              </div>

              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-teal-700">
                <Stethoscope className="h-4 w-4" />
                <span>
                  {profile.specializations.length > 0
                    ? profile.specializations.join(' · ')
                    : profile.primarySpecialization ?? 'General Medical Practice'}
                </span>
              </p>

              <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase className="h-4 w-4 text-slate-400" />
                  {profile.experienceYears} years experience
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-slate-400" />
                  {profile.consultationDurationMins} min consultation
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="h-4 w-4 text-slate-400" />
                  {profile.languagesSpoken.join(', ')}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-5 py-4 sm:min-w-[210px] sm:text-right">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Consultation Fee
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {formatCurrencyFromPaise(profile.consultationFeePaise)}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {profile.isAcceptingBookings ? 'Accepting appointments' : 'Bookings paused'}
            </div>
          </div>
        </div>

        {profile.bio && (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">About</h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {profile.bio}
            </p>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Award className="h-4 w-4 text-teal-700" />
            Qualifications &amp; Degrees
          </h3>
          {profile.qualifications.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No qualifications added yet.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {profile.qualifications.map((q) => (
                <li key={q.id} className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                  <div className="text-sm font-semibold text-slate-900">{q.degree}</div>
                  <div className="text-xs text-slate-600">
                    {q.institution}
                    {q.yearCompleted ? ` · ${q.yearCompleted}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Building2 className="h-4 w-4 text-teal-700" />
            Hospital / Clinic Location
          </h3>
          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-700">
            <div className="font-semibold text-slate-900">{profile.clinicName}</div>
            <p className="mt-1">{profile.clinicAddress}</p>
            <p className="text-slate-600">
              {profile.city}, {profile.state}
              {profile.postalCode ? ` – ${profile.postalCode}` : ''}
            </p>
          </div>

          <h4 className="mt-5 text-sm font-semibold text-slate-900">
            Expertise &amp; Areas of Treatment
          </h4>
          {profile.expertise.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No specific treatment areas listed yet.</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {profile.expertise.map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800"
                >
                  {item}
                </span>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">Services Offered</h3>
        {profile.services.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No services listed yet.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {profile.services.map((svc) => (
              <div
                key={svc.id}
                className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{svc.name}</div>
                  {svc.description && (
                    <p className="mt-1 text-xs text-slate-600">{svc.description}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    Duration: {svc.durationMins ?? profile.consultationDurationMins} mins
                  </p>
                </div>
                <div className="shrink-0 text-sm font-bold text-slate-900">
                  {formatCurrencyFromPaise(svc.feePaise ?? profile.consultationFeePaise)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
