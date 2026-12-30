'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export function PublicHeader({
  showBackToDirectory = false,
}: {
  showBackToDirectory?: boolean;
}) {
  const pathname = usePathname() ?? '';
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeHash, setActiveHash] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncHash = () => {
      setActiveHash(window.location.hash || '');
    };

    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => {
      window.removeEventListener('hashchange', syncHash);
    };
  }, [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined' || pathname !== '/') return;
    const hash = window.location.hash;
    if (hash !== '#specialties' && hash !== '#about') return;

    const targetId = hash.slice(1);
    const rafId = requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    return () => cancelAnimationFrame(rafId);
  }, [pathname]);

  const handleSectionLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: 'specialties' | 'about',
  ) => {
    setMobileOpen(false);
    const nextHash = `#${sectionId}`;
    const isHomePage =
      pathname === '/' || (typeof window !== 'undefined' && window.location.pathname === '/');

    if (!isHomePage) {
      return;
    }

    const target = document.getElementById(sectionId);
    if (!target) {
      return;
    }

    event.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.history.replaceState(null, '', `/${nextHash}`);
    setActiveHash(nextHash);
  };

  const isDoctorsActive = pathname.startsWith('/doctors');
  const isSpecialtiesActive = pathname === '/' && activeHash === '#specialties';
  const isAboutActive = pathname === '/' && activeHash === '#about';

  const activeNavClass = 'bg-accent font-semibold text-primary hover:bg-accent hover:text-primary';

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-foreground focus:shadow-elevated"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="sm:hidden"
                  aria-label="Open menu"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-5">
                <SheetHeader className="border-b border-border pb-4">
                  <SheetTitle className="flex items-center gap-2 text-navy">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                      H
                    </span>
                    <span>HMS Health</span>
                  </SheetTitle>
                  <SheetDescription>Verified Care &amp; Token Scheduling</SheetDescription>
                </SheetHeader>
                <div className="mt-4 flex flex-col gap-2">
                  <Button
                    asChild
                    variant="outline"
                    className={cn('justify-start', isDoctorsActive && activeNavClass)}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Link href="/doctors" aria-current={isDoctorsActive ? 'page' : undefined}>
                      <Search className="h-4 w-4 text-primary" />
                      <span>Find Doctors</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className={cn('justify-start', isSpecialtiesActive && activeNavClass)}
                  >
                    <Link
                      href="/#specialties"
                      aria-current={isSpecialtiesActive ? 'location' : undefined}
                      onClick={(event) => handleSectionLinkClick(event, 'specialties')}
                    >
                      Specialties
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className={cn('justify-start', isAboutActive && activeNavClass)}
                  >
                    <Link
                      href="/#about"
                      aria-current={isAboutActive ? 'location' : undefined}
                      onClick={(event) => handleSectionLinkClick(event, 'about')}
                    >
                      About Us
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="justify-start"
                    onClick={() => setMobileOpen(false)}
                  >
                    <Link href="/login">Sign in</Link>
                  </Button>
                  <Button asChild className="justify-start" onClick={() => setMobileOpen(false)}>
                    <Link href="/register">Get Started</Link>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>

            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-bold tracking-tight text-navy"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
                H
              </span>
              <span>HMS Health</span>
            </Link>
          </div>

          <nav aria-label="Public navigation" className="hidden items-center gap-2 sm:flex">
            {showBackToDirectory ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/doctors">← All Doctors</Link>
              </Button>
            ) : (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className={cn(isDoctorsActive && activeNavClass)}
              >
                <Link href="/doctors" aria-current={isDoctorsActive ? 'page' : undefined}>
                  Find Doctors
                </Link>
              </Button>
            )}
            <Button
              asChild
              variant="ghost"
              size="sm"
              className={cn(isSpecialtiesActive && activeNavClass)}
            >
              <Link
                href="/#specialties"
                aria-current={isSpecialtiesActive ? 'location' : undefined}
                onClick={(event) => handleSectionLinkClick(event, 'specialties')}
              >
                Specialties
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className={cn(isAboutActive && activeNavClass)}
            >
              <Link
                href="/#about"
                aria-current={isAboutActive ? 'location' : undefined}
                onClick={(event) => handleSectionLinkClick(event, 'about')}
              >
                About Us
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">Get Started</Link>
            </Button>
          </nav>

          <div className="flex items-center gap-2 sm:hidden">
            {showBackToDirectory ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/doctors">← Doctors</Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href="/doctors">Find Doctors</Link>
              </Button>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
