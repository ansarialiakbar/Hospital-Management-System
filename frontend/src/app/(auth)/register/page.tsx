'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { registerDoctorSchema, registerPatientSchema } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { getDashboardPathForRole, useAuth } from '@/hooks/useAuth';
import { ApiClientError, type FieldErrorMap } from '@/lib/api-client';
import { cn } from '@/lib/utils';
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
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-xl shadow-elevated">
        <CardHeader className="space-y-3 pb-4">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
            >
              ← Back to HMS Health
            </Link>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
              H
            </span>
          </div>
          <div>
            <CardTitle className="text-2xl font-bold text-navy">Create your HMS account</CardTitle>
            <CardDescription className="mt-1">
              Register as a patient to book appointments, or apply as a verified doctor.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/70 p-1">
            <button
              type="button"
              onClick={() => {
                setRole('PATIENT');
                setFieldErrors({});
                setError(null);
              }}
              className={cn(
                'rounded-lg py-2 text-sm font-semibold transition',
                role === 'PATIENT'
                  ? 'bg-card text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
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
              className={cn(
                'rounded-lg py-2 text-sm font-semibold transition',
                role === 'DOCTOR'
                  ? 'bg-card text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Doctor
            </button>
          </div>

          {error && (
            <Alert variant="destructive" className="mt-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full Name" htmlFor="reg-full-name" required error={fieldError('fullName')}>
                <Input
                  id="reg-full-name"
                  type="text"
                  required
                  aria-invalid={Boolean(fieldError('fullName'))}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={role === 'DOCTOR' ? 'Dr. Ananya Sharma' : 'Rahul Verma'}
                />
              </FormField>

              <FormField label="Email" htmlFor="reg-email" required error={fieldError('email')}>
                <Input
                  id="reg-email"
                  type="email"
                  required
                  aria-invalid={Boolean(fieldError('email'))}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={`Phone ${role === 'PATIENT' ? '(Optional)' : '(Required)'}`}
                htmlFor="reg-phone"
                required={role === 'DOCTOR'}
                error={fieldError('phone')}
              >
                <Input
                  id="reg-phone"
                  type="tel"
                  required={role === 'DOCTOR'}
                  aria-invalid={Boolean(fieldError('phone'))}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                />
              </FormField>

              <FormField
                label="Password"
                htmlFor="reg-password"
                required
                error={fieldError('password')}
                hint="Min 8 characters with uppercase, lowercase, number, and special character."
              >
                <Input
                  id="reg-password"
                  type="password"
                  required
                  aria-invalid={Boolean(fieldError('password'))}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, e.g. Doctor@123"
                />
              </FormField>
            </div>

            {role === 'DOCTOR' && (
              <div className="space-y-4 pt-2">
                <Separator />
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Clinic &amp; Verification Details (Requires Admin Approval)
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Medical Registration Number"
                    htmlFor="reg-mci"
                    required
                    error={fieldError('registrationNumber')}
                  >
                    <Input
                      id="reg-mci"
                      type="text"
                      required
                      aria-invalid={Boolean(fieldError('registrationNumber'))}
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                      placeholder="MCI-123456"
                    />
                  </FormField>

                  <FormField
                    label="Clinic / Hospital Name"
                    htmlFor="reg-clinic-name"
                    required
                    error={fieldError('clinicName')}
                  >
                    <Input
                      id="reg-clinic-name"
                      type="text"
                      required
                      aria-invalid={Boolean(fieldError('clinicName'))}
                      value={clinicName}
                      onChange={(e) => setClinicName(e.target.value)}
                      placeholder="City Heart Clinic"
                    />
                  </FormField>
                </div>

                <FormField
                  label="Clinic Address"
                  htmlFor="reg-clinic-addr"
                  required
                  error={fieldError('clinicAddress')}
                >
                  <Input
                    id="reg-clinic-addr"
                    type="text"
                    required
                    aria-invalid={Boolean(fieldError('clinicAddress'))}
                    value={clinicAddress}
                    onChange={(e) => setClinicAddress(e.target.value)}
                    placeholder="12 MG Road"
                  />
                </FormField>

                <div className="grid gap-4 sm:grid-cols-4">
                  <FormField
                    label="City"
                    htmlFor="reg-city"
                    required
                    error={fieldError('city')}
                    className="sm:col-span-2"
                  >
                    <Input
                      id="reg-city"
                      type="text"
                      required
                      aria-invalid={Boolean(fieldError('city'))}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Bengaluru"
                    />
                  </FormField>

                  <FormField
                    label="State"
                    htmlFor="reg-state"
                    required
                    error={fieldError('state')}
                    className="sm:col-span-2"
                  >
                    <Input
                      id="reg-state"
                      type="text"
                      required
                      aria-invalid={Boolean(fieldError('state'))}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Karnataka"
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Consultation Fee (INR)"
                    htmlFor="reg-fee"
                    required
                    error={fieldError('consultationFeePaise')}
                  >
                    <Input
                      id="reg-fee"
                      type="number"
                      min={0}
                      required
                      aria-invalid={Boolean(fieldError('consultationFeePaise'))}
                      value={feeRupees}
                      onChange={(e) => setFeeRupees(e.target.value)}
                    />
                  </FormField>

                  <FormField
                    label="Experience (Years)"
                    htmlFor="reg-exp"
                    required
                    error={fieldError('experienceYears')}
                  >
                    <Input
                      id="reg-exp"
                      type="number"
                      min={0}
                      max={80}
                      required
                      aria-invalid={Boolean(fieldError('experienceYears'))}
                      value={experienceYears}
                      onChange={(e) => setExperienceYears(e.target.value)}
                    />
                  </FormField>
                </div>
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting
                ? 'Creating account...'
                : `Register as ${role === 'DOCTOR' ? 'Doctor' : 'Patient'}`}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already registered?{' '}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
          <Skeleton className="h-96 w-full max-w-xl rounded-xl" />
        </div>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
