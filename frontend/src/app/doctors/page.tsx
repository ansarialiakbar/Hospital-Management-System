'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, MapPin, Search, SlidersHorizontal, Stethoscope } from 'lucide-react';
import type {
  PaginatedResponse,
  PublicDoctorSummary,
  SpecializationItem,
} from '@hms/shared';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate, formatCurrencyFromPaise } from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

type AvailabilityFilter = '' | 'any' | 'today' | 'next_3_days' | 'next_7_days';
type SortOption = 'experience_desc' | 'fee_asc' | 'fee_desc' | 'next_available';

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
        minFeeRupees.trim() !== '' ? Math.max(0, Math.round(Number(minFeeRupees) * 100)) : undefined;
      const maxFeePaise =
        maxFeeRupees.trim() !== '' ? Math.max(0, Math.round(Number(maxFeeRupees) * 100)) : undefined;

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
  }, [availability, availableDate, location, maxFeeRupees, minFeeRupees, page, q, sort, specialization]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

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
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-bold text-teal-700">
            HMS Health
          </Link>
          <div className="flex items-center gap-4 text-sm font-medium">
            <Link href="/login" className="text-slate-700 hover:text-teal-700">
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-teal-700 px-4 py-2 text-white hover:bg-teal-800"
            >
              Register
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Find Verified Doctors</h1>
            <p className="mt-1 text-sm text-slate-600">
              Search by doctor name, specialization, clinic location, consultation fee, and real-time
              availability.
            </p>
          </div>
          {doctors && (
            <div className="text-sm font-medium text-slate-600">
              {doctors.pagination.total} doctor{doctors.pagination.total === 1 ? '' : 's'} found
            </div>
          )}
        </div>

        <form
          onSubmit={handleFilterSubmit}
          className="mb-8 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Doctor name, clinic, or treatment..."
                aria-label="Search by doctor name or treatment"
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <select
              value={specialization}
              onChange={(e) => {
                setSpecialization(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by specialization"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All specializations</option>
              {specializations.map((spec) => (
                <option key={spec.id} value={spec.slug}>
                  {spec.name}
                </option>
              ))}
            </select>

            <div>
              <input
                type="text"
                list="hms-doctor-locations"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City, state, or clinic area..."
                aria-label="Filter by location"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Any availability</option>
              <option value="today">Available today</option>
              <option value="next_3_days">Available next 3 days</option>
              <option value="next_7_days">Available next 7 days</option>
              <option value="any">Has upcoming open slots</option>
            </select>
          </div>

          <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="block text-xs font-medium text-slate-600">Min Fee (INR)</label>
              <input
                type="number"
                min={0}
                value={minFeeRupees}
                onChange={(e) => setMinFeeRupees(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Max Fee (INR)</label>
              <input
                type="number"
                min={0}
                value={maxFeeRupees}
                onChange={(e) => setMaxFeeRupees(e.target.value)}
                placeholder="Any"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Specific Date</label>
              <input
                type="date"
                value={availableDate}
                onChange={(e) => {
                  setAvailableDate(e.target.value);
                  if (e.target.value) setAvailability('');
                  setPage(1);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Sort By</label>
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as SortOption);
                  setPage(1);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="experience_desc">Most Experienced</option>
                <option value="next_available">Soonest Available</option>
                <option value="fee_asc">Fee: Low to High</option>
                <option value="fee_desc">Fee: High to Low</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Apply
              </button>
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>
          </div>
        </form>

        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-60 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : !doctors || doctors.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">No doctors matched your search</h2>
            <p className="mt-1 text-sm text-slate-600">
              Try broadening your fee range, location, or availability filters.
            </p>
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {doctors.items.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900">{doc.fullName}</h2>
                        <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-teal-700">
                          <Stethoscope className="h-4 w-4" />
                          <span>{doc.primarySpecialization ?? 'General Practice'}</span>
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {doc.experienceYears} yrs exp
                      </span>
                    </div>

                    <div className="mt-3 flex items-start gap-1.5 text-xs text-slate-600">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>
                        {doc.clinicName} · {doc.city}, {doc.state}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {doc.consultationDurationMins} min · {doc.languagesSpoken.join(', ')}
                      </span>
                    </div>

                    <div className="mt-3">
                      {doc.isAcceptingBookings && doc.nextAvailableSlotUtc ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                          <Calendar className="h-3.5 w-3.5" />
                          Available from {formatAppointmentDate(doc.nextAvailableSlotUtc)}
                        </span>
                      ) : doc.isAcceptingBookings ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                          <Calendar className="h-3.5 w-3.5" />
                          Open for token booking
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                          Currently paused
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                    <div>
                      <div className="text-xs text-slate-500">Consultation Fee</div>
                      <div className="text-base font-bold text-slate-900">
                        {formatCurrencyFromPaise(doc.consultationFeePaise)}
                      </div>
                    </div>
                    <Link
                      href={`/doctors/${doc.slug}`}
                      className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      View Profile
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {doctors.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-sm text-slate-600">
                <span>
                  Page {doctors.pagination.page} of {doctors.pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= doctors.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
