'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { resetPasswordSchema } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { ApiClientError, type FieldErrorMap } from '@/lib/api-client';
import { authService } from '@/services/auth.service';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const tokenFromUrl = searchParams.get('token') ?? '';
  const toast = useToast();

  const [token, setToken] = useState('');

  useEffect(() => {
    if (tokenFromUrl) {
      setToken(tokenFromUrl);
    }
  }, [tokenFromUrl]);

  const [newPassword, setNewPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSuccessMessage(null);

    const parsed = resetPasswordSchema.safeParse({ token, newPassword });
    if (!parsed.success) {
      const errs = parsed.error.flatten().fieldErrors as FieldErrorMap;
      setFieldErrors(errs);
      const firstMsg = Object.values(errs).flat()[0] ?? 'Please fix the highlighted fields.';
      setError(firstMsg);
      toast.error('Validation failed', firstMsg);
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await authService.resetPassword({ token, newPassword });
      setSuccessMessage(res.message);
      toast.success('Password updated', res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.getFieldErrors());
        const msg = err.getReadableMessage();
        setError(msg);
        toast.error('Password reset failed', msg);
      } else {
        const msg = 'Unable to reset password.';
        setError(msg);
        toast.error('Password reset failed', msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/login" className="text-sm font-semibold text-teal-700">
          ← Back to Sign in
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Choose a new password</h1>

        {successMessage && (
          <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
            {successMessage}{' '}
            <Link href="/login" className="font-semibold underline">
              Sign in now
            </Link>
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {!tokenFromUrl && (
            <div>
              <label className="block text-sm font-medium text-slate-700">Reset Token</label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {fieldErrors.token?.[0] && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.token[0]}</p>
              )}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">New Password</label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Min 8 chars, e.g. Strong@123"
            />
            {fieldErrors.newPassword?.[0] ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.newPassword[0]}</p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500">
                Min 8 characters with uppercase, lowercase, number, and special character.
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Resetting...' : 'Reset password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-600">Loading...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
