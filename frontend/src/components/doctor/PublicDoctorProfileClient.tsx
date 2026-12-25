'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calendar, CheckCircle2, Clock, Stethoscope } from 'lucide-react';
import type { PublicDoctorDetail, PublicDoctorSession } from '@hms/shared';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { useToast } from '@/components/ToastProvider';
import { DoctorPublicProfileView } from '@/components/doctor/DoctorPublicProfileView';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError } from '@/lib/api-client';
import {
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatCurrencyFromPaise,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { bookingService } from '@/services/booking.service';
import { doctorService } from '@/services/doctor.service';

interface PublicDoctorProfileClientProps {
  slug: string;
  initialDoctor: PublicDoctorDetail | null;
}

const SELECT_CLASSES =
  'flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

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
  const [sessions, setSessions] = useState<PublicDoctorSession[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);

  const [selectedAvailabilityId, setSelectedAvailabilityId] = useState<string | null>(null);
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
    setIsLoadingSessions(true);
    setSelectedAvailabilityId(null);
    void doctorService
      .listPublicDoctorSessions(slug, selectedDate)
      .then((list) => {
        setSessions(list);
        if (list[0]) {
          setSelectedAvailabilityId(list[0].availabilityId);
        }
      })
      .catch(() => setSessions([]))
      .finally(() => setIsLoadingSessions(false));
  }, [doctor, selectedDate, slug]);

  const activeServices = useMemo(
    () => (doctor ? doctor.services.filter((s) => s.isActive) : []),
    [doctor],
  );

  const selectedSession = useMemo(
    () => sessions.find((s) => s.availabilityId === selectedAvailabilityId) ?? null,
    [sessions, selectedAvailabilityId],
  );

  const selectedService = useMemo(
    () => activeServices.find((s) => s.id === selectedServiceId) ?? null,
    [activeServices, selectedServiceId],
  );

  const estimatedFeePaise = doctor
    ? (selectedService?.feePaise ?? doctor.consultationFeePaise)
    : 0;

  const handleReserveClick = async () => {
    if (!doctor || !selectedSession) {
      toast.error('Select a session', 'Please choose an available clinic session first.');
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
        doctorId: doctor.id,
        availabilityId: selectedSession.availabilityId,
        appointmentDate: selectedDate,
        serviceId: selectedServiceId || null,
        reasonForVisit: reasonForVisit.trim() || null,
      });
      toast.success(
        'Appointment booking started',
        `Reference ${reservation.bookingReference}. Complete payment to get your token number.`,
      );
      router.push(`/patient/bookings/${reservation.id}`);
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.getReadableMessage()
          : 'Unable to reserve this clinic session. Please try another date.';
      toast.error('Booking failed', message);
      try {
        const refreshed = await doctorService.listPublicDoctorSessions(slug, selectedDate);
        setSessions(refreshed);
        setSelectedAvailabilityId(refreshed[0]?.availabilityId ?? null);
      } catch {
        setSessions([]);
      }
    } finally {
      setIsReserving(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader showBackToDirectory />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10"
      >
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-56 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : error || !doctor ? (
          <EmptyState
            icon={<Stethoscope className="h-5 w-5" />}
            title="Doctor Profile Unavailable"
            description={
              error ?? 'This doctor profile could not be found or is pending verification.'
            }
            action={
              <Button asChild>
                <Link href="/doctors">Browse Verified Doctors</Link>
              </Button>
            }
          />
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

            <Card>
              <CardHeader className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Calendar className="h-5 w-5 text-primary" />
                    <span>Available Dates &amp; Clinic Sessions</span>
                  </CardTitle>
                  <CardDescription>
                    Clinic hours shown in {doctor.timezone}. Select a date and session to receive
                    your sequential token number.
                  </CardDescription>
                </div>
                <Input
                  type="date"
                  value={selectedDate}
                  min={minDate || undefined}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Choose appointment date"
                  className="w-full sm:w-44"
                />
              </CardHeader>

              <CardContent className="space-y-5">
                {doctor.availableDates.length > 0 && (
                  <div>
                    <div className="mb-2 text-xs font-medium text-muted-foreground">
                      Upcoming dates doctor is available:
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {doctor.availableDates.slice(0, 14).map((d) => {
                        const active = selectedDate === d.date;
                        return (
                          <button
                            key={d.date}
                            type="button"
                            onClick={() => setSelectedDate(d.date)}
                            className={cn(
                              'shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition-colors',
                              active
                                ? 'border-primary bg-accent text-navy shadow-sm'
                                : 'border-border bg-card text-foreground hover:border-slate-300',
                            )}
                          >
                            <div className="font-semibold">
                              {formatAppointmentDate(`${d.date}T00:00:00Z`, 'UTC')}
                            </div>
                            <div className="text-[11px] font-medium text-primary">Available</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isLoadingSessions ? (
                  <Skeleton className="h-24 w-full rounded-xl" />
                ) : !doctor.isAcceptingBookings ? (
                  <Alert variant="warning">
                    <AlertDescription>
                      This doctor is currently not accepting new bookings.
                    </AlertDescription>
                  </Alert>
                ) : sessions.length === 0 ? (
                  <EmptyState
                    title={`No clinic sessions scheduled on ${selectedDate}`}
                    description="Select another upcoming date above to view available sessions."
                    className="py-7"
                  />
                ) : (
                  <div className="space-y-6">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {sessions.map((clinicSession) => {
                        const isSelected = selectedAvailabilityId === clinicSession.availabilityId;
                        return (
                          <button
                            key={clinicSession.availabilityId}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedAvailabilityId(clinicSession.availabilityId)}
                            className={cn(
                              'flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors',
                              isSelected
                                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                : 'border-teal-200 bg-accent/60 text-navy hover:bg-accent',
                            )}
                          >
                            <div>
                              <div className="text-sm font-semibold">{clinicSession.label}</div>
                              <div
                                className={cn(
                                  'mt-0.5 flex items-center gap-1.5 text-xs',
                                  isSelected ? 'text-teal-50' : 'text-primary',
                                )}
                              >
                                <Clock className="h-3.5 w-3.5" />
                                <span>
                                  {formatAppointmentTimeRange(
                                    clinicSession.startTimeUtc,
                                    clinicSession.endTimeUtc,
                                    doctor.timezone,
                                  )}
                                </span>
                              </div>
                            </div>
                            <Badge
                              variant={isSelected ? 'outline' : 'teal'}
                              className={cn(
                                isSelected && 'border-white/40 bg-white/15 text-white',
                              )}
                            >
                              Token Queue
                            </Badge>
                          </button>
                        );
                      })}
                    </div>

                    <div className="rounded-xl border border-border bg-muted/40 p-5">
                      <h3 className="text-sm font-semibold text-navy">Appointment Details</h3>

                      <div className="mt-4 grid gap-4 md:grid-cols-2">
                        <FormField
                          label="Consultation Service (Optional)"
                          htmlFor="booking-service"
                        >
                          <select
                            id="booking-service"
                            value={selectedServiceId}
                            onChange={(e) => setSelectedServiceId(e.target.value)}
                            className={SELECT_CLASSES}
                          >
                            <option value="">
                              Standard Consultation (
                              {formatCurrencyFromPaise(doctor.consultationFeePaise)} ·{' '}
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
                        </FormField>

                        <FormField label="Reason for Visit (Optional)" htmlFor="booking-reason">
                          <Textarea
                            id="booking-reason"
                            rows={2}
                            maxLength={500}
                            value={reasonForVisit}
                            onChange={(e) => setReasonForVisit(e.target.value)}
                            placeholder="Briefly describe symptoms or consultation purpose..."
                            className="min-h-[68px]"
                          />
                        </FormField>
                      </div>

                      <Separator className="my-4" />

                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="text-xs text-muted-foreground">
                          {selectedSession ? (
                            <div className="flex items-center gap-1.5 font-medium text-navy">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                              <span>
                                {selectedSession.label}:{' '}
                                {formatAppointmentDate(
                                  selectedSession.startTimeUtc,
                                  doctor.timezone,
                                )}{' '}
                                ·{' '}
                                {formatAppointmentTimeRange(
                                  selectedSession.startTimeUtc,
                                  selectedSession.endTimeUtc,
                                  doctor.timezone,
                                )}{' '}
                                · Fee: {formatCurrencyFromPaise(estimatedFeePaise)} (Token issued on
                                confirmation)
                              </span>
                            </div>
                          ) : (
                            <span>Select a clinic session above to book your token.</span>
                          )}
                        </div>

                        <Button
                          type="button"
                          size="lg"
                          disabled={
                            !selectedSession ||
                            isReserving ||
                            isAuthLoading ||
                            (session !== null && session.user.role !== 'PATIENT')
                          }
                          onClick={() => void handleReserveClick()}
                        >
                          {isReserving
                            ? 'Preparing Booking...'
                            : !session && !isAuthLoading
                              ? 'Sign in to Book & Get Token'
                              : session && session.user.role !== 'PATIENT'
                                ? 'Patient Account Required'
                                : 'Review & Get Token'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
