'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock } from 'lucide-react';
import type { PublicAvailableSlot, PublicDoctorDetail } from '@hms/shared';
import { DoctorPublicProfileView } from '@/components/doctor/DoctorPublicProfileView';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate, formatAppointmentTimeRange } from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

interface PublicDoctorProfileClientProps {
  slug: string;
  initialDoctor: PublicDoctorDetail | null;
}

export function PublicDoctorProfileClient({
  slug,
  initialDoctor,
}: PublicDoctorProfileClientProps) {
  const [doctor, setDoctor] = useState<PublicDoctorDetail | null>(initialDoctor);
  const [isLoading, setIsLoading] = useState(!initialDoctor);
  const [error, setError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState(
    initialDoctor?.availableDates[0]?.date ?? '',
  );
  const [minDate, setMinDate] = useState('');
  const [slots, setSlots] = useState<PublicAvailableSlot[]>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setMinDate(today);
    setSelectedDate((prev) => prev || initialDoctor?.availableDates[0]?.date || today);
  }, [initialDoctor]);

  useEffect(() => {
    if (initialDoctor || !slug) return;
    setIsLoading(true);
    setError(null);
    void doctorService
      .getPublicDoctorBySlug(slug)
      .then((doc) => {
        setDoctor(doc);
        if (doc.availableDates[0]?.date) {
          setSelectedDate(doc.availableDates[0].date);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Doctor profile not found');
      })
      .finally(() => setIsLoading(false));
  }, [initialDoctor, slug]);

  useEffect(() => {
    if (!slug || !selectedDate || !doctor) return;
    setIsLoadingSlots(true);
    void doctorService
      .listPublicDoctorSlots(slug, selectedDate)
      .then(setSlots)
      .catch(() => setSlots([]))
      .finally(() => setIsLoadingSlots(false));
  }, [doctor, selectedDate, slug]);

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
          <div className="space-y-6">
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

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                    <Calendar className="h-5 w-5 text-teal-700" />
                    Available Dates &amp; Appointment Slots
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Times shown in clinic timezone ({doctor.timezone}). Only open future slots are
                    displayed.
                  </p>
                </div>
                <input
                  type="date"
                  value={selectedDate}
                  min={minDate || undefined}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Choose appointment date"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {doctor.availableDates.length > 0 && (
                <div className="mt-4">
                  <div className="mb-2 text-xs font-medium text-slate-600">
                    Upcoming dates with open slots:
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {doctor.availableDates.slice(0, 14).map((d) => {
                      const active = selectedDate === d.date;
                      return (
                        <button
                          key={d.date}
                          type="button"
                          onClick={() => setSelectedDate(d.date)}
                          className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'border-teal-600 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <div className="font-semibold">
                            {formatAppointmentDate(`${d.date}T00:00:00Z`, 'UTC')}
                          </div>
                          <div className="text-[11px] text-teal-700">
                            {d.availableCount} slot{d.availableCount === 1 ? '' : 's'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {isLoadingSlots ? (
                <div className="mt-4 h-20 animate-pulse rounded-xl bg-slate-100" />
              ) : !doctor.isAcceptingBookings ? (
                <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                  This doctor is currently not accepting new bookings.
                </p>
              ) : slots.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
                  No available slots on {selectedDate}. Select another date above.
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                  {slots.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-2.5 text-xs font-semibold text-teal-900"
                    >
                      <Clock className="h-3.5 w-3.5 text-teal-700" />
                      <span>
                        {formatAppointmentTimeRange(
                          slot.startTimeUtc,
                          slot.endTimeUtc,
                          doctor.timezone,
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
