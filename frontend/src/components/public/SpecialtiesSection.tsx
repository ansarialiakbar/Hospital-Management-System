'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Baby,
  Bone,
  Brain,
  Ear,
  Eye,
  HeartPulse,
  Search,
  Smile,
  Sparkles,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import type { SpecializationItem } from '@hms/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorService } from '@/services/doctor.service';

interface SpecialtiesSectionProps {
  initialItems?: SpecializationItem[];
}

const INITIAL_VISIBLE_COUNT = 8;

const ICON_BY_KEY: Record<string, LucideIcon> = {
  heart: HeartPulse,
  cardiology: HeartPulse,
  sparkles: Sparkles,
  dermatology: Sparkles,
  bone: Bone,
  orthopedics: Bone,
  brain: Brain,
  neurology: Brain,
  baby: Baby,
  pediatrics: Baby,
  gynecology: Activity,
  dentistry: Smile,
  dental: Smile,
  eye: Eye,
  ophthalmology: Eye,
  ear: Ear,
  ent: Ear,
  stethoscope: Stethoscope,
  'general-medicine': Stethoscope,
};

function resolveSpecialtyIcon(item: SpecializationItem): LucideIcon {
  const iconKey = item.icon?.trim().toLowerCase();
  if (iconKey && ICON_BY_KEY[iconKey]) {
    return ICON_BY_KEY[iconKey];
  }
  const slugKey = item.slug.trim().toLowerCase();
  if (ICON_BY_KEY[slugKey]) {
    return ICON_BY_KEY[slugKey];
  }
  return Stethoscope;
}

export function SpecialtiesSection({ initialItems }: SpecialtiesSectionProps) {
  const [specialties, setSpecialties] = useState<SpecializationItem[]>(initialItems ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(!initialItems);
  const [hasError, setHasError] = useState<boolean>(false);
  const [showAll, setShowAll] = useState<boolean>(false);

  useEffect(() => {
    if (initialItems) return;
    let active = true;

    doctorService
      .listSpecializations()
      .then((data) => {
        if (!active) return;
        setSpecialties(Array.isArray(data) ? data : []);
        setHasError(false);
      })
      .catch(() => {
        if (!active) return;
        setSpecialties([]);
        setHasError(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialItems]);

  const hasMoreThanInitial = specialties.length > INITIAL_VISIBLE_COUNT;
  const visibleSpecialties =
    showAll || !hasMoreThanInitial ? specialties : specialties.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <section
      id="specialties"
      aria-labelledby="specialties-heading"
      className="mt-20 scroll-mt-24 border-t border-border/80 pt-16"
    >
      <div className="mx-auto max-w-2xl text-center">
        <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
          Medical Specialties
        </Badge>
        <h2
          id="specialties-heading"
          className="mt-4 text-2xl font-bold tracking-tight text-navy sm:text-4xl sm:leading-[1.15]"
        >
          Our Specialties
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          Explore a range of medical specialties and connect with experienced doctors for the
          healthcare support you need.
        </p>
      </div>

      {isLoading ? (
        <div
          aria-label="Loading medical specialties"
          className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="border-border/80 bg-card p-5 shadow-card">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <Skeleton className="mt-4 h-5 w-2/3" />
              <Skeleton className="mt-2 h-4 w-full" />
              <Skeleton className="mt-1.5 h-4 w-4/5" />
              <Skeleton className="mt-5 h-9 w-full rounded-md" />
            </Card>
          ))}
        </div>
      ) : specialties.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<Stethoscope className="h-5 w-5" />}
            title={
              hasError ? 'Unable to load specialties right now' : 'No specialties available yet'
            }
            description={
              hasError
                ? 'Please browse all verified doctors directly while specialty listings refresh.'
                : 'Specialties will appear here as soon as approved doctors are available for booking.'
            }
            action={
              <Button asChild size="sm">
                <Link href="/doctors">
                  <Search className="h-4 w-4" aria-hidden="true" />
                  <span>Browse Doctors</span>
                </Link>
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {visibleSpecialties.map((specialty) => {
              const Icon = resolveSpecialtyIcon(specialty);
              const doctorCountLabel =
                typeof specialty.doctorCount === 'number' && specialty.doctorCount > 0
                  ? `${specialty.doctorCount} ${specialty.doctorCount === 1 ? 'Doctor' : 'Doctors'}`
                  : null;

              return (
                <Card
                  key={specialty.id}
                  className="group flex h-full flex-col border-border/80 bg-card shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-elevated"
                >
                  <CardContent className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      {doctorCountLabel && (
                        <Badge variant="outline" className="text-[11px] font-medium">
                          {doctorCountLabel}
                        </Badge>
                      )}
                    </div>

                    <h3 className="mt-4 text-base font-semibold leading-snug text-navy">
                      {specialty.name}
                    </h3>
                    <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                      {specialty.description?.trim() ||
                        `Consult approved ${specialty.name.toLowerCase()} specialists on HMS Health.`}
                    </p>

                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="mt-5 w-full justify-between group-hover:border-primary/50 group-hover:text-primary"
                    >
                      <Link href={`/doctors?specialization=${encodeURIComponent(specialty.slug)}`}>
                        <span>Explore Doctors</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {hasMoreThanInitial && (
            <div className="mt-8 flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setShowAll((prev) => !prev)}
              >
                <span>
                  {showAll
                    ? 'Show Fewer Specialties'
                    : `View All Specialties (${specialties.length})`}
                </span>
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
