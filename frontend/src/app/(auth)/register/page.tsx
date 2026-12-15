'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiClientError } from '@/lib/api-client';
import { getDashboardPathForRole, useAuth } from '@/hooks/useAuth';
import { authService } from '@/services/auth.service';

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession } = useAuth();

  const [role, setRole] = useState<'PATIENT' | 'DOCTOR'>('PATIENT');

  useEffect(() => {
    if (searchParams.get('role') === 'doctor') {
      setRole('DOCTOR');
    }
  }, [searchParams]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Doctor onboarding fields
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [feeRupees, setFeeRupees] = useState('500');
  const [experienceYears, setExperienceYears] = useState('3');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const me =
        role === 'PATIENT'
          ? await authService.registerPatient({
              fullName,
              email,
              phone: phone || undefined,
              password,
            })
          : await authService.registerDoctor({
              fullName,
              email,
              phone,
              password,
              registrationNumber,
              clinicName,
              clinicAddress,
              city,
              state: stateName,
              consultationFeePaise: Math.max(0, Math.round(Number(feeRupees || 0) * 100)),
              consultationDurationMins: 15,
              experienceYears: Number(experienceYears || 0),
              languagesSpoken: ['English'],
              timezone: 'Asia/Kolkata',
            });

      setSession(me);
      router.push(getDashboardPathForRole(me.user.role));
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Registration failed. Please check your details.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="text-sm font-semibold text-teal-700">
          ← Back to HMS Health
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Create your HMS account</h1>

        <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setRole('PATIENT')}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              role === 'PATIENT' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            Patient
          </button>
          <button
            type="button"
            onClick={() => setRole('DOCTOR')}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              role === 'DOCTOR' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            Doctor
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder={role === 'DOCTOR' ? 'Dr. Ananya Sharma' : 'Rahul Verma'}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="you@example.com"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Phone {role === 'PATIENT' ? '(Optional)' : '(Required)'}
              </label>
              <input
                type="tel"
                required={role === 'DOCTOR'}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="+919876543210"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Min 8 chars, Aa1!"
              />
            </div>
          </div>

          {role === 'DOCTOR' && (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Clinic & Verification Details (Requires Admin Approval)
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Medical Registration Number
                  </label>
                  <input
                    type="text"
                    required
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="MCI-123456"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Clinic / Hospital Name</label>
                  <input
                    type="text"
                    required
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="City Heart Clinic"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Clinic Address</label>
                <input
                  type="text"
                  required
                  value={clinicAddress}
                  onChange={(e) => setClinicAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="12 MG Road"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Bengaluru"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">State</label>
                  <input
                    type="text"
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Karnataka"
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Consultation Fee (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={feeRupees}
                    onChange={(e) => setFeeRupees(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Experience (Years)</label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    required
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Creating account...' : `Register as ${role === 'DOCTOR' ? 'Doctor' : 'Patient'}`}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-teal-700 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading registration...</div>}>
      <RegisterFormContent />
    </Suspense>
  );
}
