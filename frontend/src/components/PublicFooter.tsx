'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { PublicContactSettings } from '@hms/shared';
import { Separator } from '@/components/ui/separator';
import { formatWhatsappHref, getSiteConfig } from '@/lib/site-config';
import { siteService } from '@/services/site.service';

const LINK_CLASSES =
  'text-sm text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-sm';

export function PublicFooter() {
  const site = getSiteConfig();
  const [dynamicContact, setDynamicContact] = useState<PublicContactSettings | null>(null);
  const currentYear = new Date().getFullYear();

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
  const hasContactDetails = Boolean(
    contact.email || contact.phone || contact.whatsapp || contact.address,
  );

  return (
    <footer className="mt-auto border-t border-border bg-card text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand Section */}
          <div className="lg:col-span-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-navy"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
                H
              </span>
              <span>{site.appName}</span>
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Modern doctor appointment scheduling, clinic token queues, and transparent booking
              management for patients and healthcare providers.
            </p>

            {site.socialLinks.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Social media">
                {site.socialLinks.map((social) => (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-navy transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{social.label}</span>
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-navy">
              Quick Links
            </h2>
            <ul className="mt-3.5 space-y-2.5">
              <li>
                <Link href="/" className={LINK_CLASSES}>
                  Home
                </Link>
              </li>
              <li>
                <Link href="/#about" className={LINK_CLASSES}>
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/doctors" className={LINK_CLASSES}>
                  Find Doctors
                </Link>
              </li>
              <li>
                <Link href="/doctors" className={LINK_CLASSES}>
                  Book Appointment
                </Link>
              </li>
              <li>
                <Link href="/contact" className={LINK_CLASSES}>
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          {/* For Patients */}
          <div className="lg:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-navy">
              For Patients
            </h2>
            <ul className="mt-3.5 space-y-2.5">
              <li>
                <Link href="/#how-it-works" className={LINK_CLASSES}>
                  How It Works
                </Link>
              </li>
              <li>
                <Link href="/patient/appointments" className={LINK_CLASSES}>
                  My Appointments
                </Link>
              </li>
              <li>
                <Link href="/login" className={LINK_CLASSES}>
                  Login
                </Link>
              </li>
              <li>
                <Link href="/register" className={LINK_CLASSES}>
                  Register
                </Link>
              </li>
            </ul>
          </div>

          {/* For Doctors */}
          <div className="lg:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-navy">
              For Doctors
            </h2>
            <ul className="mt-3.5 space-y-2.5">
              <li>
                <Link href="/login" className={LINK_CLASSES}>
                  Doctor Login
                </Link>
              </li>
              <li>
                <Link href="/register?role=doctor" className={LINK_CLASSES}>
                  Doctor Registration
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact & Legal */}
          <div className="lg:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-navy">
              Contact &amp; Legal
            </h2>
            {hasContactDetails ? (
              <ul className="mt-3.5 space-y-2 text-sm text-muted-foreground">
                {contact.phone && (
                  <li className="flex items-start gap-2">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <a href={`tel:${contact.phone}`} className="hover:text-primary">
                      {contact.phone}
                    </a>
                  </li>
                )}
                {contact.whatsapp && whatsappHref && (
                  <li className="flex items-start gap-2">
                    <MessageCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-primary"
                    >
                      WhatsApp: {contact.whatsapp}
                    </a>
                  </li>
                )}
                {contact.email && (
                  <li className="flex items-start gap-2">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <a href={`mailto:${contact.email}`} className="break-all hover:text-primary">
                      {contact.email}
                    </a>
                  </li>
                )}
                {contact.address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{contact.address}</span>
                  </li>
                )}
              </ul>
            ) : (
              <p className="mt-3.5 text-xs leading-relaxed text-muted-foreground">
                Clinic addresses are shown on each verified doctor profile. Visit{' '}
                <Link href="/contact" className="font-medium text-primary hover:underline">
                  Contact Us
                </Link>{' '}
                for portal support options.
              </p>
            )}

            <ul className="mt-4 space-y-2 border-t border-border/70 pt-3">
              <li>
                <Link href="/privacy" className={LINK_CLASSES}>
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className={LINK_CLASSES}>
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className={LINK_CLASSES}>
                  Cancellation &amp; Refund Policy
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <Separator className="my-8" />

        <div className="flex flex-col gap-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p suppressHydrationWarning>
            &copy; {currentYear} {site.appName}. All rights reserved.
          </p>
          <p className="max-w-xl leading-relaxed sm:text-right">
            Disclaimer: {site.appName} facilitates appointment scheduling and queue management and
            does not provide medical advice or emergency care. For medical emergencies, contact local
            emergency services immediately.
          </p>
        </div>
      </div>
    </footer>
  );
}
