'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { MapPin, Search, Stethoscope } from 'lucide-react';
import type {
  PaginatedResponse,
  PublicDoctorSummary,
  SpecializationItem,
} from '@hms/shared';
import { ApiClientError } from '@/lib/api-client';
import { formatCurrencyFromPaise } from '@/lib/format';
import { doctorService } from '@/services/doctor.service';

export default function PublicDoctorsDirectoryPage() {
  const [doctors, setDoctors] = useState<PaginatedResponse<PublicDoctorSummary> | null>(null);
  const [specializations, setSpecializations] = useState<SpecializationItem[]>([]);
  const [q, setQ] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void doctorService
      .listSpecializations()
      .then(setSpecializations)
      .catch(() => {});
  }, []);

  const loadDoctors = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await doctorService.listPublicDoctors({
        q: q.trim() || undefined,
        specialization: specialization || undefined,
        city: city.trim() || undefined,
        page,
      });
      setDoctors(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctors');
    } finally {
      setIsLoading(false);
    }
  }, [city, page, q, specialization]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void loadDoctors();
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
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900">Find Verified Doctors</h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse approved specialists, qualifications, clinic locations, and consultation fees.
          </p>
        </div>

        <form
          onSubmit={handleFilterSubmit}
          className="mb-8 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Doctor or clinic name..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={specialization}
            onChange={(e) => {
              setSpecialization(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All specializations</option>
            {specializations.map((spec) => (
              <option key={spec.id} value={spec.slug}>
                {spec.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City (e.g., Bengaluru)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <button
            type="submit"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Search Doctors
          </button>
        </form>

        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : !doctors || doctors.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">No doctors found</h2>
            <p className="mt-1 text-sm text-slate-600">
              No approved doctor profiles matched your criteria yet. Try clearing your filters.
            </p>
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

                    <div className="mt-2 text-xs text-slate-500">
                      Languages: {doc.languagesSpoken.join(', ')}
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
