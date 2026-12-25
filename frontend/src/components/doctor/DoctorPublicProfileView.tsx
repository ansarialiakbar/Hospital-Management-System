'use client';

import React, { useEffect, useState } from 'react';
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
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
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

  useEffect(() => {
    setImgFailed(false);
  }, [profile.profilePhotoUrl]);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-5">
              {profile.profilePhotoUrl && !imgFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.profilePhotoUrl}
                  alt={profile.fullName}
                  onError={() => setImgFailed(true)}
                  className="h-24 w-24 shrink-0 rounded-2xl border border-border object-cover"
                />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-accent text-2xl font-bold text-primary">
                  {getInitials(profile.fullName)}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-bold text-navy">{profile.fullName}</h2>
                  <Badge variant="teal" className="gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{isPreview ? 'Profile Preview' : 'Verified Doctor'}</span>
                  </Badge>
                </div>

                <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-primary">
                  <Stethoscope className="h-4 w-4 shrink-0" />
                  <span>
                    {profile.specializations.length > 0
                      ? profile.specializations.join(' · ')
                      : profile.primarySpecialization ?? 'General Medical Practice'}
                  </span>
                </p>

                <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-4 w-4 text-primary" />
                    <span>{profile.experienceYears} years experience</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-primary" />
                    <span>{profile.consultationDurationMins} min consultation</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="h-4 w-4 text-primary" />
                    <span>{profile.languagesSpoken.join(', ')}</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/40 px-5 py-4 sm:min-w-[210px] sm:text-right">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Consultation Fee
              </div>
              <div className="tabular-metric mt-1 text-2xl font-bold text-navy">
                {formatCurrencyFromPaise(profile.consultationFeePaise)}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {profile.isAcceptingBookings ? 'Accepting appointments' : 'Bookings paused'}
              </div>
            </div>
          </div>

          {profile.bio && (
            <>
              <Separator className="my-5" />
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  About
                </h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">
                  {profile.bio}
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Award className="h-4 w-4 text-primary" />
              <span>Qualifications &amp; Degrees</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {profile.qualifications.length === 0 ? (
              <p className="text-sm text-muted-foreground">No qualifications added yet.</p>
            ) : (
              <ul className="space-y-3">
                {profile.qualifications.map((q) => (
                  <li key={q.id} className="rounded-xl border border-border bg-muted/40 px-4 py-3">
                    <div className="text-sm font-semibold text-navy">{q.degree}</div>
                    <div className="text-xs text-muted-foreground">
                      {q.institution}
                      {q.yearCompleted ? ` · ${q.yearCompleted}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-primary" />
              <span>Hospital / Clinic Location</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-foreground">
              <div className="font-semibold text-navy">{profile.clinicName}</div>
              <p className="mt-1">{profile.clinicAddress}</p>
              <p className="text-muted-foreground">
                {profile.city}, {profile.state}
                {profile.postalCode ? ` – ${profile.postalCode}` : ''}
              </p>
            </div>

            <h4 className="mt-5 text-sm font-semibold text-navy">
              Expertise &amp; Areas of Treatment
            </h4>
            {profile.expertise.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No specific treatment areas listed yet.
              </p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {profile.expertise.map((item) => (
                  <Badge key={item} variant="teal">
                    {item}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Services Offered</CardTitle>
        </CardHeader>
        <CardContent>
          {profile.services.length === 0 ? (
            <p className="text-sm text-muted-foreground">No services listed yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {profile.services.map((svc) => (
                <div
                  key={svc.id}
                  className="flex items-start justify-between gap-4 rounded-xl border border-border p-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-navy">{svc.name}</div>
                    {svc.description && (
                      <p className="mt-1 text-xs text-muted-foreground">{svc.description}</p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      Duration: {svc.durationMins ?? profile.consultationDurationMins} mins
                    </p>
                  </div>
                  <div className="shrink-0 text-sm font-bold tabular-nums text-navy">
                    {formatCurrencyFromPaise(svc.feePaise ?? profile.consultationFeePaise)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
