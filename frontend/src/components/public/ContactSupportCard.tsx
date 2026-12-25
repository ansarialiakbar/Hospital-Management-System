'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { PublicContactSettings } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatWhatsappHref, getSiteConfig } from '@/lib/site-config';
import { siteService } from '@/services/site.service';

export function ContactSupportCard() {
  const site = getSiteConfig();
  const [dynamicContact, setDynamicContact] = useState<PublicContactSettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    void siteService.getPublicContact().then((data) => {
      if (!cancelled && data) {
        setDynamicContact(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const contact = {
    email: dynamicContact?.email ?? site.contact.email,
    phone: dynamicContact?.phone ?? site.contact.phone,
    whatsapp: dynamicContact?.whatsapp ?? site.contact.whatsapp,
    address: dynamicContact?.address ?? site.contact.address,
  };

  const whatsappHref = contact.whatsapp ? formatWhatsappHref(contact.whatsapp) : null;
  const hasDirectContact = Boolean(
    contact.email || contact.phone || contact.whatsapp || contact.address,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Platform Support</CardTitle>
        <CardDescription>
          {hasDirectContact
            ? `Official support channels configured for ${site.appName}.`
            : 'Sign in to your account portal to manage bookings, view receipts, or submit an issue.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {hasDirectContact ? (
          <ul className="space-y-3 text-sm text-foreground">
            {contact.phone && (
              <li className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <a href={`tel:${contact.phone}`} className="font-medium text-navy hover:text-primary">
                  {contact.phone}
                </a>
              </li>
            )}
            {contact.whatsapp && whatsappHref && (
              <li className="flex items-start gap-2.5">
                <MessageCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-navy hover:text-primary"
                >
                  WhatsApp: {contact.whatsapp}
                </a>
              </li>
            )}
            {contact.email && (
              <li className="flex items-start gap-2.5">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <a
                  href={`mailto:${contact.email}`}
                  className="font-medium text-navy hover:text-primary"
                >
                  {contact.email}
                </a>
              </li>
            )}
            {contact.address && (
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{contact.address}</span>
              </li>
            )}
          </ul>
        ) : (
          <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            Direct support contact details have not been configured by the administrator yet.
            Existing patients can review booking status, cancellations, or report appointment issues
            inside the Patient Portal.
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <Button asChild size="sm">
            <Link href="/patient/appointments">
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>My Appointments</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
