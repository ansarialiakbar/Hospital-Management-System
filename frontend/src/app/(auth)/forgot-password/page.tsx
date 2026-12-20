'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiClientError } from '@/lib/api-client';
import { authService } from '@/services/auth.service';

export default function ForgotPasswordPage() {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const res = await authService.forgotPassword({ email });
      setSuccessMessage(res.message);
      toast.success('Reset instructions sent', res.message);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to process request.';
      setError(msg);
      toast.error('Request failed', msg);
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
            <CardTitle className="text-2xl font-bold text-navy">Reset your password</CardTitle>
            <CardDescription className="mt-1">
              Enter your email address and we will send password reset instructions.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          {successMessage && (
            <Alert variant="success" className="mb-4">
              <AlertDescription>{successMessage}</AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField label="Email address" htmlFor="email" required>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </FormField>

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? 'Sending...' : 'Send reset link'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
