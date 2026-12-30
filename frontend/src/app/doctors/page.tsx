'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, MapPin, Search, SlidersHorizontal, Stethoscope } from 'lucide-react';
import type {
  PaginatedResponse,
  PublicDoctorSummary,
  SpecializationItem,
} from '@hms/shared';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate, formatCurrencyFromPaise } from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

type AvailabilityFilter = '' | 'any' | 'today' | 'next_3_days' | 'next_7_days';
type SortOption = 'experience_desc' | 'fee_asc' | 'fee_desc' | 'next_available';

const SELECT_CLASSES =
  'flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

export default function PublicDoctorsDirectoryPage() {
  const [doctors, setDoctors] = useState<PaginatedResponse<PublicDoctorSummary> | null>(null);
  const [specializations, setSpecializations] = useState<SpecializationItem[]>([]);
  const [locations, setLocations] = useState<Array<{ city: string; state: string }>>([]);

  const [q, setQ] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [location, setLocation] = useState('');
  const [minFeeRupees, setMinFeeRupees] = useState('');
  const [maxFeeRupees, setMaxFeeRupees] = useState('');
  const [availability, setAvailability] = useState<AvailabilityFilter>('');
  const [availableDate, setAvailableDate] = useState('');
  const [sort, setSort] = useState<SortOption>('experience_desc');
  const [page, setPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersInitialized, setFiltersInitialized] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const specParam = params.get('specialization')?.trim();
      if (specParam) {
        setSpecialization(specParam);
      }
    }
    setFiltersInitialized(true);
  }, []);

  useEffect(() => {
    void doctorService
      .listSpecializations()
      .then(setSpecializations)
      .catch(() => {});
    void doctorService
      .listPublicLocations()
      .then(setLocations)
      .catch(() => {});
  }, []);

  const loadDoctors = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const minFeePaise =
        minFeeRupees.trim() !== ''
          ? Math.max(0, Math.round(Number(minFeeRupees) * 100))
          : undefined;
      const maxFeePaise =
        maxFeeRupees.trim() !== ''
          ? Math.max(0, Math.round(Number(maxFeeRupees) * 100))
          : undefined;

      const res = await doctorService.listPublicDoctors({
        q: q.trim() || undefined,
        specialization: specialization || undefined,
        location: location.trim() || undefined,
        minFeePaise,
        maxFeePaise,
        availability: availability || undefined,
        availableDate: availableDate || undefined,
        sort,
        page,
      });
      setDoctors(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to load doctors');
    } finally {
      setIsLoading(false);
    }
  }, [
    availability,
    availableDate,
    location,
    maxFeeRupees,
    minFeeRupees,
    page,
    q,
    sort,
    specialization,
  ]);

  useEffect(() => {
    if (!filtersInitialized) return;
    void loadDoctors();
  }, [filtersInitialized, loadDoctors]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void loadDoctors();
  };

  const handleClearFilters = () => {
    setQ('');
    setSpecialization('');
    setLocation('');
    setMinFeeRupees('');
    setMaxFeeRupees('');
    setAvailability('');
    setAvailableDate('');
    setSort('experience_desc');
    setPage(1);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10"
      >
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-bold text-navy">Find Verified Doctors</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Search by doctor name, specialization, clinic location, consultation fee, and
              real-time availability.
            </p>
          </div>
          {doctors && (
            <Badge variant="navy" className="w-fit px-3 py-1 text-xs tabular-nums">
              {doctors.pagination.total} doctor{doctors.pagination.total === 1 ? '' : 's'} found
            </Badge>
          )}
        </div>

        <Card className="mb-8">
          <CardContent className="p-5">
            <form onSubmit={handleFilterSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Doctor name, clinic, or treatment..."
                    aria-label="Search by doctor name or treatment"
                    className="pl-9"
                  />
                </div>

                <select
                  value={specialization}
                  onChange={(e) => {
                    setSpecialization(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by specialization"
                  className={SELECT_CLASSES}
                >
                  <option value="">All specializations</option>
                  {specializations.map((spec) => (
                    <option key={spec.id} value={spec.slug}>
                      {spec.name}
                    </option>
                  ))}
                </select>

                <div>
                  <Input
                    type="text"
                    list="hms-doctor-locations"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City, state, or clinic area..."
                    aria-label="Filter by location"
                  />
                  <datalist id="hms-doctor-locations">
                    {locations.map((loc) => (
                      <option key={`${loc.city}-${loc.state}`} value={loc.city}>
                        {loc.city}, {loc.state}
                      </option>
                    ))}
                  </datalist>
                </div>

                <select
                  value={availability}
                  onChange={(e) => {
                    setAvailability(e.target.value as AvailabilityFilter);
                    if (e.target.value) setAvailableDate('');
                    setPage(1);
                  }}
                  aria-label="Filter by availability"
                  className={SELECT_CLASSES}
                >
                  <option value="">Any availability</option>
                  <option value="today">Available today</option>
                  <option value="next_3_days">Available next 3 days</option>
                  <option value="next_7_days">Available next 7 days</option>
                  <option value="any">Has upcoming open slots</option>
                </select>
              </div>

              <Separator />

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <FormField label="Min Fee (INR)" htmlFor="filter-min-fee">
                  <Input
                    id="filter-min-fee"
                    type="number"
                    min={0}
                    value={minFeeRupees}
                    onChange={(e) => setMinFeeRupees(e.target.value)}
                    placeholder="0"
                  />
                </FormField>

                <FormField label="Max Fee (INR)" htmlFor="filter-max-fee">
                  <Input
                    id="filter-max-fee"
                    type="number"
                    min={0}
                    value={maxFeeRupees}
                    onChange={(e) => setMaxFeeRupees(e.target.value)}
                    placeholder="Any"
                  />
                </FormField>

                <FormField label="Specific Date" htmlFor="filter-specific-date">
                  <Input
                    id="filter-specific-date"
                    type="date"
                    value={availableDate}
                    onChange={(e) => {
                      setAvailableDate(e.target.value);
                      if (e.target.value) setAvailability('');
                      setPage(1);
                    }}
                  />
                </FormField>

                <FormField label="Sort By" htmlFor="filter-sort">
                  <select
                    id="filter-sort"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value as SortOption);
                      setPage(1);
                    }}
                    className={SELECT_CLASSES}
                  >
                    <option value="experience_desc">Most Experienced</option>
                    <option value="next_available">Soonest Available</option>
                    <option value="fee_asc">Fee: Low to High</option>
                    <option value="fee_desc">Fee: High to Low</option>
                  </select>
                </FormField>

                <div className="flex items-end gap-2">
                  <Button type="submit" className="flex-1">
                    <SlidersHorizontal className="h-4 w-4" />
                    <span>Apply</span>
                  </Button>
                  <Button type="button" variant="outline" onClick={handleClearFilters}>
                    Reset
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {error && (
          <Alert variant="destructive" className="mb-6">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-60 w-full rounded-xl" />
            ))}
          </div>
        ) : !doctors || doctors.items.length === 0 ? (
          <EmptyState
            icon={<Stethoscope className="h-5 w-5" />}
            title="No doctors matched your search"
            description="Try broadening your fee range, location, or availability filters."
            action={
              <Button type="button" variant="outline" onClick={handleClearFilters}>
                Clear All Filters
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {doctors.items.map((doc) => (
                <Card
                  key={doc.id}
                  className="flex flex-col justify-between transition-colors hover:border-primary/40"
                >
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold text-navy">{doc.fullName}</h2>
                        <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-primary">
                          <Stethoscope className="h-4 w-4 shrink-0" />
                          <span>{doc.primarySpecialization ?? 'General Practice'}</span>
                        </p>
                      </div>
                      <Badge variant="neutral" className="shrink-0 tabular-nums">
                        {doc.experienceYears} yrs exp
                      </Badge>
                    </div>

                    <div className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>
                        {doc.clinicName} · {doc.city}, {doc.state}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {doc.consultationDurationMins} min · {doc.languagesSpoken.join(', ')}
                      </span>
                    </div>

                    <div className="mt-3.5">
                      {doc.isAcceptingBookings && doc.nextAvailableSlotUtc ? (
                        <Badge variant="teal" className="gap-1.5 py-1">
                          <Calendar className="h-3.5 w-3.5" />
                          <span>
                            Available from {formatAppointmentDate(doc.nextAvailableSlotUtc)}
                          </span>
                        </Badge>
                      ) : doc.isAcceptingBookings ? (
                        <Badge variant="teal" className="gap-1.5 py-1">
                          <Calendar className="h-3.5 w-3.5" />
                          <span>Open for token booking</span>
                        </Badge>
                      ) : (
                        <Badge variant="neutral" className="py-1">
                          Currently paused
                        </Badge>
                      )}
                    </div>
                  </CardContent>

                  <CardFooter className="flex items-center justify-between border-t border-border/80 bg-muted/25 px-5 py-3.5">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        Consultation Fee
                      </div>
                      <div className="tabular-metric text-base font-bold text-navy">
                        {formatCurrencyFromPaise(doc.consultationFeePaise)}
                      </div>
                    </div>
                    <Button asChild size="sm">
                      <Link href={`/doctors/${doc.slug}`}>View Profile</Link>
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>

            {doctors.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>
                  Page {doctors.pagination.page} of {doctors.pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= doctors.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
