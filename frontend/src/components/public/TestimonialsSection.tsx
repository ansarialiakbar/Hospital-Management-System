'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Film, Play, Quote, Star, Stethoscope } from 'lucide-react';
import type { PublicTestimonialItem, TestimonialType } from '@hms/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { testimonialsService } from '@/services/testimonials.service';

interface TestimonialsSectionProps {
  initialItems?: PublicTestimonialItem[];
}

function getInitials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean).slice(0, 2);
  const chars = parts.map((p) => p[0]?.toUpperCase() ?? '').join('');
  return chars || 'PT';
}

function formatDuration(seconds: number | null): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function PatientAuthorRow({ item }: { item: PublicTestimonialItem }) {
  return (
    <div className="flex items-center gap-3 border-t border-border/80 pt-3.5">
      {item.patientAvatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.patientAvatarUrl}
          alt={item.patientDisplayName}
          loading="lazy"
          className="h-10 w-10 shrink-0 rounded-full border border-border object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-primary"
        >
          {getInitials(item.patientDisplayName)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-navy">{item.patientDisplayName}</div>
        {item.doctorName && (
          <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
            <Stethoscope className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{item.doctorName}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function TestimonialsSection({ initialItems }: TestimonialsSectionProps) {
  const [items, setItems] = useState<PublicTestimonialItem[]>(initialItems ?? []);
  const [loaded, setLoaded] = useState<boolean>(Boolean(initialItems));
  const [typeFilter, setTypeFilter] = useState<'ALL' | TestimonialType>('ALL');
  const [activeVideoItem, setActiveVideoItem] = useState<PublicTestimonialItem | null>(null);

  useEffect(() => {
    if (initialItems) return;
    let active = true;
    testimonialsService
      .listPublic({ limit: 12 })
      .then((data) => {
        if (!active) return;
        setItems(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!active) return;
        setItems([]);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [initialItems]);

  const counts = useMemo(() => {
    const video = items.filter((t) => t.type === 'VIDEO').length;
    const text = items.filter((t) => t.type === 'TEXT').length;
    return { all: items.length, video, text };
  }, [items]);

  const orderedItems = useMemo(() => {
    const filtered =
      typeFilter === 'ALL' ? items : items.filter((item) => item.type === typeFilter);
    return [...filtered].sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return a.displayOrder - b.displayOrder;
    });
  }, [items, typeFilter]);

  if (!loaded || items.length === 0) {
    return null;
  }

  const showTypeTabs = counts.video > 0 && counts.text > 0;

  return (
    <section
      id="testimonials"
      aria-labelledby="testimonials-heading"
      className="mt-20 scroll-mt-24 border-t border-border/80 pt-16"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
            Patient Stories
          </Badge>
          <h2
            id="testimonials-heading"
            className="mt-3 text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Trusted experiences shared by real patients
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Verified stories and consultation journeys published with explicit patient consent.
          </p>
        </div>

        {showTypeTabs && (
          <div
            role="group"
            aria-label="Filter patient testimonials"
            className="inline-flex w-fit items-center gap-1 rounded-lg border border-border bg-card p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={typeFilter === 'ALL' ? 'default' : 'ghost'}
              onClick={() => setTypeFilter('ALL')}
            >
              All ({counts.all})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={typeFilter === 'VIDEO' ? 'default' : 'ghost'}
              onClick={() => setTypeFilter('VIDEO')}
            >
              Video ({counts.video})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={typeFilter === 'TEXT' ? 'default' : 'ghost'}
              onClick={() => setTypeFilter('TEXT')}
            >
              Written ({counts.text})
            </Button>
          </div>
        )}
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {orderedItems.map((item) => {
          const durationLabel = formatDuration(item.videoDuration);
          const isVideo = item.type === 'VIDEO' && Boolean(item.videoSecureUrl);

          return (
            <Card
              key={item.id}
              className={`flex flex-col overflow-hidden transition-colors ${
                item.isFeatured
                  ? 'border-primary/45 shadow-elevated ring-1 ring-primary/15'
                  : 'border-border/80 shadow-card hover:border-primary/35'
              }`}
            >
              {isVideo ? (
                <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                  {item.videoThumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.videoThumbnailUrl}
                      alt={`${item.title} video thumbnail`}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-navy/90 text-slate-300">
                      <Film className="h-10 w-10" aria-hidden="true" />
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent"
                  />

                  <div className="absolute left-3 top-3 flex items-center gap-1.5">
                    {item.isFeatured && (
                      <Badge variant="teal" className="gap-1 shadow-sm">
                        <Star className="h-3 w-3" aria-hidden="true" />
                        <span>Featured</span>
                      </Badge>
                    )}
                    {durationLabel && (
                      <span className="rounded bg-slate-950/80 px-2 py-0.5 text-[11px] font-medium text-white">
                        {durationLabel}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={`Play video testimonial from ${item.patientDisplayName}`}
                    onClick={() => setActiveVideoItem(item)}
                    className="group absolute inset-0 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-navy shadow-lg transition-transform group-hover:scale-105">
                      <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              ) : null}

              <CardContent className="flex flex-1 flex-col justify-between p-5">
                <div className="space-y-3">
                  {!isVideo && (
                    <div className="flex items-center justify-between gap-2">
                      <Quote className="h-5 w-5 text-primary/70" aria-hidden="true" />
                      {item.isFeatured && (
                        <Badge variant="teal" className="gap-1">
                          <Star className="h-3 w-3" aria-hidden="true" />
                          <span>Featured</span>
                        </Badge>
                      )}
                    </div>
                  )}

                  <h3 className="text-base font-bold leading-snug text-navy">{item.title}</h3>

                  {item.content && (
                    <p className="line-clamp-4 text-sm leading-relaxed text-muted-foreground">
                      {item.content}
                    </p>
                  )}
                </div>

                <div className="mt-5">
                  <PatientAuthorRow item={item} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog
        open={Boolean(activeVideoItem)}
        onOpenChange={(open) => {
          if (!open) setActiveVideoItem(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          {activeVideoItem && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
                  <span>{activeVideoItem.title}</span>
                  {activeVideoItem.isFeatured && (
                    <Badge variant="teal" className="gap-1">
                      <Star className="h-3 w-3" aria-hidden="true" />
                      <span>Featured</span>
                    </Badge>
                  )}
                </DialogTitle>
                <DialogDescription>
                  Shared by {activeVideoItem.patientDisplayName}
                  {activeVideoItem.doctorName ? ` · ${activeVideoItem.doctorName}` : ''}
                </DialogDescription>
              </DialogHeader>

              {activeVideoItem.videoSecureUrl && (
                <video
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  poster={activeVideoItem.videoThumbnailUrl ?? undefined}
                  src={activeVideoItem.videoSecureUrl}
                  aria-label={`Patient testimonial video from ${activeVideoItem.patientDisplayName}`}
                  className="aspect-video w-full rounded-lg border border-border bg-slate-950"
                />
              )}

              {activeVideoItem.content && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {activeVideoItem.content}
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
