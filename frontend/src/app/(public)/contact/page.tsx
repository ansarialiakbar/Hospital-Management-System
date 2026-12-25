import type { Metadata } from 'next';
import Link from 'next/link';
import { Search, ShieldCheck } from 'lucide-react';
import { PublicFooter } from '@/components/PublicFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { ContactSupportCard } from '@/components/public/ContactSupportCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSiteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Contact & Support | HMS Health',
  description: 'Support channels and clinic directory guidance for HMS Health patients and doctors.',
};

export default function ContactPage() {
  const site = getSiteConfig();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 outline-none sm:px-6 sm:py-16"
      >
        <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
          Contact &amp; Support
        </Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy sm:text-4xl">
          How to reach clinic and booking support
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          {site.appName} provides online doctor discovery, token booking, and payment receipts. Use
          the verified channels below for clinic-specific or booking inquiries.
        </p>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <ContactSupportCard />

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Clinic &amp; Doctor Inquiries</CardTitle>
              <CardDescription>
                Each listed doctor profile includes verified clinic details, consultation fees, and
                available session hours.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start gap-3 text-sm text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p>
                  Only admin-verified doctor profiles appear in the public directory with their
                  hospital or clinic address.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button asChild size="sm">
                  <Link href="/doctors">
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span>Find Doctors</span>
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/register?role=doctor">Doctor Registration</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
