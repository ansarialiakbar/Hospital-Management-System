'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calendar, CheckCircle2, Clock } from 'lucide-react';
import type { PublicAvailableSlot, PublicDoctorDetail } from '@hms/shared';
import { DoctorPublicProfileView } from '@/components/doctor/DoctorPublicProfileView';
import { useToast } from '@/components/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
} from '@/lib/format';
import { bookingService } from '@/services/booking.service';
import { doctorService } from '@/services/doctor.service';

interface PublicDoctorProfileClientProps {
  slug: string;
  initialDoctor: PublicDoctorDetail | null;
}

export function PublicDoctorProfileClient({
  slug,
  initialDoctor,
}: PublicDoctorProfileClientProps) {
  const router = useRouter();
  const { session, isLoading: isAuthLoading } = useAuth();
  const toast = useToast();

  const [doctor, setDoctor] = useState<PublicDoctorDetail | null>(initialDoctor);
  const [isLoading, setIsLoading] = useState(!initialDoctor);
  const [error, setError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState(
    initialDoctor?.availableDates[0]?.date ?? '',
  );
  const [minDate, setMinDate] = useState('');
  const [slots, setSlots] = useState<PublicAvailableSlot[]>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [reasonForVisit, setReasonForVisit] = useState('');
  const [isReserving, setIsReserving] = useState(false);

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
    setSelectedSlotId(null);
    void doctorService
      .listPublicDoctorSlots(slug, selectedDate)
      .then(setSlots)
      .catch(() => setSlots([]))
      .finally(() => setIsLoadingSlots(false));
  }, [doctor, selectedDate, slug]);

  const activeServices = useMemo(
    () => (doctor ? doctor.services.filter((s) => s.isActive) : []),
    [doctor],
  );

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === selectedSlotId) ?? null,
    [slots, selectedSlotId],
  );

  const selectedService = useMemo(
    () => activeServices.find((s) => s.id === selectedServiceId) ?? null,
    [activeServices, selectedServiceId],
  );

  const estimatedFeePaise = doctor
    ? (selectedService?.feePaise ?? doctor.consultationFeePaise)
    : 0;

  const handleReserveClick = async () => {
    if (!doctor || !selectedSlot) {
      toast.error('Select a slot', 'Please choose an available appointment time slot first.');
      return;
    }

    if (!session) {
      router.push(`/login?next=${encodeURIComponent(`/doctors/${doctor.slug}`)}`);
      return;
    }

    if (session.user.role !== 'PATIENT') {
      toast.error('Patient account required', 'Please sign in as a patient to book an appointment.');
      return;
    }

    setIsReserving(true);
    try {
      const reservation = await bookingService.reserve({
        slotId: selectedSlot.id,
        serviceId: selectedServiceId || null,
        reasonForVisit: reasonForVisit.trim() || null,
      });
      toast.success(
        'Slot temporarily reserved',
        `Reference ${reservation.bookingReference} held for 10 minutes.`,
      );
      router.push(`/patient/bookings/${reservation.id}`);
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.getReadableMessage()
          : 'Unable to reserve this slot. Please try another.';
      toast.error('Reservation failed', message);
      setSelectedSlotId(null);
      try {
        const refreshed = await doctorService.listPublicDoctorSlots(slug, selectedDate);
        setSlots(refreshed);
      } catch {
        setSlots([]);
      }
    } finally {
      setIsReserving(false);
    }
  };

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
                <div className="mt-4 space-y-6">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                    {slots.map((slot) => {
                      const isSelected = selectedSlotId === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedSlotId(slot.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                            isSelected
                              ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                              : 'border-teal-200 bg-teal-50/60 text-teal-900 hover:border-teal-400 hover:bg-teal-100/70'
                          }`}
                        >
                          <Clock
                            className={`h-3.5 w-3.5 ${isSelected ? 'text-white' : 'text-teal-700'}`}
                          />
                          <span>
                            {formatAppointmentTimeRange(
                              slot.startTimeUtc,
                              slot.endTimeUtc,
                              doctor.timezone,
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-5">
                    <h3 className="text-sm font-semibold text-slate-900">Appointment Details</h3>

                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      <div>
                        <label
                          htmlFor="booking-service"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Consultation Service (Optional)
                        </label>
                        <select
                          id="booking-service"
                          value={selectedServiceId}
                          onChange={(e) => setSelectedServiceId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                        >
                          <option value="">
                            Standard Consultation ({formatCurrencyFromPaise(doctor.consultationFeePaise)} ·{' '}
                            {doctor.consultationDurationMins} mins)
                          </option>
                          {activeServices.map((srv) => (
                            <option key={srv.id} value={srv.id}>
                              {srv.name} (
                              {formatCurrencyFromPaise(
                                srv.feePaise ?? doctor.consultationFeePaise,
                              )}{' '}
                              · {srv.durationMins ?? doctor.consultationDurationMins} mins)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="booking-reason"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Reason for Visit (Optional)
                        </label>
                        <textarea
                          id="booking-reason"
                          rows={2}
                          maxLength={500}
                          value={reasonForVisit}
                          onChange={(e) => setReasonForVisit(e.target.value)}
                          placeholder="Briefly describe symptoms or consultation purpose..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                      <div className="text-xs text-slate-700">
                        {selectedSlot ? (
                          <div className="flex items-center gap-1.5 font-medium text-teal-900">
                            <CheckCircle2 className="h-4 w-4 text-teal-700" />
                            <span>
                              Selected:{' '}
                              {formatAppointmentDate(selectedSlot.startTimeUtc, doctor.timezone)} ·{' '}
                              {formatAppointmentTimeRange(
                                selectedSlot.startTimeUtc,
                                selectedSlot.endTimeUtc,
                                doctor.timezone,
                              )}{' '}
                              · Estimated Fee: {formatCurrencyFromPaise(estimatedFeePaise)}
                            </span>
                          </div>
                        ) : (
                          <span>Select a time slot above to reserve your appointment.</span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={
                          !selectedSlot ||
                          isReserving ||
                          isAuthLoading ||
                          (session !== null && session.user.role !== 'PATIENT')
                        }
                        onClick={() => void handleReserveClick()}
                        className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isReserving
                          ? 'Reserving Slot...'
                          : !session && !isAuthLoading
                            ? 'Sign in to Reserve Slot'
                            : session && session.user.role !== 'PATIENT'
                              ? 'Patient Account Required'
                              : 'Review & Reserve Slot'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
