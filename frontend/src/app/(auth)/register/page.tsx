'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { registerDoctorSchema, registerPatientSchema } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { getDashboardPathForRole, useAuth } from '@/hooks/useAuth';
import { ApiClientError, type FieldErrorMap } from '@/lib/api-client';
import { authService } from '@/services/auth.service';

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession } = useAuth();
  const toast = useToast();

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
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});

  const fieldError = (name: string) => fieldErrors[name]?.[0];

  const inputClass = (name: string) =>
    `mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${
      fieldError(name)
        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500'
        : 'border-slate-300 focus:border-teal-600 focus:ring-teal-600'
    }`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (role === 'PATIENT') {
      const parsed = registerPatientSchema.safeParse({
        fullName,
        email,
        phone: phone || undefined,
        password,
      });
      if (!parsed.success) {
        const errs = parsed.error.flatten().fieldErrors as FieldErrorMap;
        setFieldErrors(errs);
        const firstMsg = Object.values(errs).flat()[0] ?? 'Please fix the highlighted fields.';
        setError(firstMsg);
        toast.error('Please check your registration details', firstMsg);
        return;
      }
    } else {
      const parsed = registerDoctorSchema.safeParse({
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
      if (!parsed.success) {
        const errs = parsed.error.flatten().fieldErrors as FieldErrorMap;
        setFieldErrors(errs);
        const firstMsg = Object.values(errs).flat()[0] ?? 'Please fix the highlighted fields.';
        setError(firstMsg);
        toast.error('Please check your registration details', firstMsg);
        return;
      }
    }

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
      toast.success(
        'Account created successfully',
        role === 'DOCTOR'
          ? 'Complete your profile while awaiting administrator approval.'
          : 'Welcome to HMS Health!',
      );
      router.push(getDashboardPathForRole(me.user.role));
    } catch (err) {
      if (err instanceof ApiClientError) {
        const errs = err.getFieldErrors();
        setFieldErrors(errs);
        const readable = err.getReadableMessage();
        setError(readable);
        toast.error('Registration failed', readable);
      } else {
        const fallback = 'Registration failed. Please check your details.';
        setError(fallback);
        toast.error('Registration failed', fallback);
      }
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
            onClick={() => {
              setRole('PATIENT');
              setFieldErrors({});
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              role === 'PATIENT' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            Patient
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('DOCTOR');
              setFieldErrors({});
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              role === 'DOCTOR' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            Doctor
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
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
                className={inputClass('fullName')}
                placeholder={role === 'DOCTOR' ? 'Dr. Ananya Sharma' : 'Rahul Verma'}
              />
              {fieldError('fullName') && (
                <p className="mt-1 text-xs text-rose-600">{fieldError('fullName')}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass('email')}
                placeholder="you@example.com"
              />
              {fieldError('email') && (
                <p className="mt-1 text-xs text-rose-600">{fieldError('email')}</p>
              )}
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
                className={inputClass('phone')}
                placeholder="+919876543210"
              />
              {fieldError('phone') && (
                <p className="mt-1 text-xs text-rose-600">{fieldError('phone')}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass('password')}
                placeholder="Min 8 chars, e.g. Doctor@123"
              />
              {fieldError('password') ? (
                <p className="mt-1 text-xs text-rose-600">{fieldError('password')}</p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">
                  Min 8 characters with uppercase, lowercase, number, and special character.
                </p>
              )}
            </div>
          </div>

          {role === 'DOCTOR' && (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Clinic &amp; Verification Details (Requires Admin Approval)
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
                    className={inputClass('registrationNumber')}
                    placeholder="MCI-123456"
                  />
                  {fieldError('registrationNumber') && (
                    <p className="mt-1 text-xs text-rose-600">{fieldError('registrationNumber')}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Clinic / Hospital Name
                  </label>
                  <input
                    type="text"
                    required
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    className={inputClass('clinicName')}
                    placeholder="City Heart Clinic"
                  />
                  {fieldError('clinicName') && (
                    <p className="mt-1 text-xs text-rose-600">{fieldError('clinicName')}</p>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Clinic Address</label>
                <input
                  type="text"
                  required
                  value={clinicAddress}
                  onChange={(e) => setClinicAddress(e.target.value)}
                  className={inputClass('clinicAddress')}
                  placeholder="12 MG Road"
                />
                {fieldError('clinicAddress') && (
                  <p className="mt-1 text-xs text-rose-600">{fieldError('clinicAddress')}</p>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={inputClass('city')}
                    placeholder="Bengaluru"
                  />
                  {fieldError('city') && (
                    <p className="mt-1 text-xs text-rose-600">{fieldError('city')}</p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">State</label>
                  <input
                    type="text"
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className={inputClass('state')}
                    placeholder="Karnataka"
                  />
                  {fieldError('state') && (
                    <p className="mt-1 text-xs text-rose-600">{fieldError('state')}</p>
                  )}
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
                    className={inputClass('consultationFeePaise')}
                  />
                  {fieldError('consultationFeePaise') && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldError('consultationFeePaise')}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Experience (Years)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    required
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className={inputClass('experienceYears')}
                  />
                  {fieldError('experienceYears') && (
                    <p className="mt-1 text-xs text-rose-600">{fieldError('experienceYears')}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting
              ? 'Creating account...'
              : `Register as ${role === 'DOCTOR' ? 'Doctor' : 'Patient'}`}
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
