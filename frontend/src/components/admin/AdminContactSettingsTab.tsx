'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Mail, MapPin, MessageCircle, Phone, Save } from 'lucide-react';
import { adminUpdateContactSettingsSchema } from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError, type FieldErrorMap } from '@/lib/api-client';
import { formatWhatsappHref } from '@/lib/site-config';
import { adminService } from '@/services/admin.service';
import { siteService } from '@/services/site.service';

export function AdminContactSettingsTab() {
  const toast = useToast();
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminService.getContactSettings();
      setPhone(data.phone ?? '');
      setWhatsapp(data.whatsapp ?? '');
      setEmail(data.email ?? '');
      setAddress(data.address ?? '');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to load contact settings');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = adminUpdateContactSettingsSchema.safeParse({
      phone,
      whatsapp,
      email,
      address,
    });

    if (!parsed.success) {
      const errs = parsed.error.flatten().fieldErrors as FieldErrorMap;
      setFieldErrors(errs);
      const firstMsg = Object.values(errs).flat()[0] ?? 'Please fix the highlighted fields.';
      setError(firstMsg);
      toast.error('Validation failed', firstMsg);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await adminService.updateContactSettings(parsed.data);
      setPhone(updated.phone ?? '');
      setWhatsapp(updated.whatsapp ?? '');
      setEmail(updated.email ?? '');
      setAddress(updated.address ?? '');
      siteService.setCachedContact(updated);
      toast.success('Footer contact details updated');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.getFieldErrors());
        const msg = err.getReadableMessage();
        setError(msg);
        toast.error('Save failed', msg);
      } else {
        const msg = 'Unable to save footer contact details.';
        setError(msg);
        toast.error('Save failed', msg);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const whatsappPreviewHref = whatsapp.trim() ? formatWhatsappHref(whatsapp.trim()) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle>Public Footer &amp; Contact Information</CardTitle>
          <CardDescription>
            Manage the support phone number, WhatsApp number, email address, and optional address
            displayed dynamically across the website footer and Contact Us page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <FormField
                label="Support Phone Number"
                htmlFor="footer-contact-phone"
                error={fieldErrors.phone?.[0]}
                hint="Include country code for international click-to-call support (e.g. +91 98765 43210)."
              >
                <Input
                  id="footer-contact-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </FormField>

              <FormField
                label="WhatsApp Number"
                htmlFor="footer-contact-whatsapp"
                error={fieldErrors.whatsapp?.[0]}
                hint="Include country code so visitors can open WhatsApp chat directly."
              >
                <Input
                  id="footer-contact-whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </FormField>

              <FormField
                label="Support Email"
                htmlFor="footer-contact-email"
                error={fieldErrors.email?.[0]}
              >
                <Input
                  id="footer-contact-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="support@yourclinic.com"
                />
              </FormField>

              <FormField
                label="Office / Helpdesk Address (Optional)"
                htmlFor="footer-contact-address"
                error={fieldErrors.address?.[0]}
              >
                <Textarea
                  id="footer-contact-address"
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Leave blank to omit street address"
                />
              </FormField>

              <div className="pt-2">
                <Button type="submit" disabled={isSaving}>
                  <Save className="h-4 w-4" />
                  <span>{isSaving ? 'Saving...' : 'Save Contact Settings'}</span>
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card className="h-fit lg:col-span-5">
        <CardHeader>
          <CardTitle className="text-base">Live Footer Preview</CardTitle>
          <CardDescription>How visitors see your Contact &amp; Legal column</CardDescription>
        </CardHeader>
        <CardContent>
          {phone.trim() || whatsapp.trim() || email.trim() || address.trim() ? (
            <ul className="space-y-3 text-sm text-muted-foreground">
              {phone.trim() && (
                <li className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="font-medium text-navy">{phone.trim()}</span>
                </li>
              )}
              {whatsapp.trim() && (
                <li className="flex items-center gap-2.5">
                  <MessageCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="font-medium text-navy">
                    WhatsApp: {whatsapp.trim()}
                    {!whatsappPreviewHref ? ' (needs >= 7 digits)' : ''}
                  </span>
                </li>
              )}
              {email.trim() && (
                <li className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="break-all font-medium text-navy">{email.trim()}</span>
                </li>
              )}
              {address.trim() && (
                <li className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{address.trim()}</span>
                </li>
              )}
            </ul>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              No contact fields entered yet. Leave any field blank to keep it hidden from the
              public footer.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
