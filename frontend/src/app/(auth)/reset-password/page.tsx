'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { resetPasswordSchema } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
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
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-md shadow-elevated">
        <CardHeader className="space-y-3 pb-4">
          <div className="flex items-center justify-between">
            <Link
              href="/login"
              className="text-sm font-semibold text-primary hover:underline"
            >
              ← Back to Sign in
            </Link>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
              H
            </span>
          </div>
          <div>
            <CardTitle className="text-2xl font-bold text-navy">Choose a new password</CardTitle>
            <CardDescription className="mt-1">
              Set a strong password for your HMS Health account.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          {successMessage && (
            <Alert variant="success" className="mb-4">
              <AlertDescription>
                {successMessage}{' '}
                <Link href="/login" className="font-semibold underline">
                  Sign in now
                </Link>
              </AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!tokenFromUrl && (
              <FormField
                label="Reset Token"
                htmlFor="reset-token"
                required
                error={fieldErrors.token?.[0]}
              >
                <Input
                  id="reset-token"
                  type="text"
                  required
                  aria-invalid={Boolean(fieldErrors.token?.[0])}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </FormField>
            )}

            <FormField
              label="New Password"
              htmlFor="new-password"
              required
              error={fieldErrors.newPassword?.[0]}
              hint="Min 8 characters with uppercase, lowercase, number, and special character."
            >
              <Input
                id="new-password"
                type="password"
                required
                aria-invalid={Boolean(fieldErrors.newPassword?.[0])}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, e.g. Strong@123"
              />
            </FormField>

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? 'Resetting...' : 'Reset password'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
          <Skeleton className="h-72 w-full max-w-md rounded-xl" />
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
