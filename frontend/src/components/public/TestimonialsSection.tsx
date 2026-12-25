'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Film, Play, Quote, Stethoscope } from 'lucide-react';
import type { PublicTestimonialItem } from '@hms/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

const MAX_VISIBLE_STACK_CARDS = 4;
const ANIMATION_DURATION_MS = 450;

function getInitials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean).slice(0, 2);
  const chars = parts.map((p) => p[0]?.toUpperCase() ?? '').join('');
  return chars || 'PT';
}

function PatientAvatar({
  name,
  avatarUrl,
  sizeClass = 'h-12 w-12',
  textClass = 'text-sm',
}: {
  name: string;
  avatarUrl: string | null;
  sizeClass?: string;
  textClass?: string;
}) {
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        loading="lazy"
        className={`${sizeClass} shrink-0 rounded-full border-2 border-primary/25 object-cover shadow-sm`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} ${textClass} flex shrink-0 items-center justify-center rounded-full border-2 border-primary/25 bg-accent font-bold text-primary`}
    >
      {getInitials(name)}
    </div>
  );
}

export function TestimonialsSection({ initialItems }: TestimonialsSectionProps) {
  const [queue, setQueue] = useState<PublicTestimonialItem[]>(initialItems ?? []);
  const [loaded, setLoaded] = useState<boolean>(Boolean(initialItems));
  const [isAnimating, setIsAnimating] = useState(false);
  const [isEnteringFeatured, setIsEnteringFeatured] = useState(false);
  const [hoveredStackId, setHoveredStackId] = useState<string | null>(null);
  const [activeVideoItem, setActiveVideoItem] = useState<PublicTestimonialItem | null>(null);
  const [viewportMode, setViewportMode] = useState<'mobile' | 'tablet' | 'desktop'>('desktop');
  const [reducedMotion, setReducedMotion] = useState(false);

  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const tabletQuery = window.matchMedia('(max-width: 1023px)');
    const mobileQuery = window.matchMedia('(max-width: 639px)');

    const syncMedia = () => {
      setReducedMotion(motionQuery.matches);
      if (mobileQuery.matches) {
        setViewportMode('mobile');
      } else if (tabletQuery.matches) {
        setViewportMode('tablet');
      } else {
        setViewportMode('desktop');
      }
    };

    syncMedia();
    motionQuery.addEventListener?.('change', syncMedia);
    tabletQuery.addEventListener?.('change', syncMedia);
    mobileQuery.addEventListener?.('change', syncMedia);

    return () => {
      motionQuery.removeEventListener?.('change', syncMedia);
      tabletQuery.removeEventListener?.('change', syncMedia);
      mobileQuery.removeEventListener?.('change', syncMedia);
    };
  }, []);

  useEffect(() => {
    if (initialItems) return;
    let active = true;
    testimonialsService
      .listPublic({ limit: 12 })
      .then((data) => {
        if (!active) return;
        setQueue(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!active) return;
        setQueue([]);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [initialItems]);

  useEffect(() => {
    return () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleSelectStackedCard = (selectedId: string) => {
    if (isAnimating || queue.length <= 1) return;

    const currentFeatured = queue[0];
    const rest = queue.slice(1);
    const clicked = rest.find((item) => item.id === selectedId);
    if (!clicked || !currentFeatured) return;

    const remaining = rest.filter((item) => item.id !== selectedId);
    const nextQueue = [clicked, ...remaining, currentFeatured];

    if (reducedMotion) {
      setQueue(nextQueue);
      return;
    }

    setIsAnimating(true);
    setIsEnteringFeatured(true);
    setQueue(nextQueue);

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (typeof requestAnimationFrame === 'function') {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = requestAnimationFrame(() => {
          setIsEnteringFeatured(false);
        });
      });
    } else {
      setIsEnteringFeatured(false);
    }

    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    animTimerRef.current = setTimeout(() => {
      setIsAnimating(false);
    }, ANIMATION_DURATION_MS);
  };

  const featured = queue[0];
  if (!loaded || !featured) {
    return null;
  }

  const stackedQueue = queue.slice(1);
  const visibleStack = stackedQueue.slice(0, MAX_VISIBLE_STACK_CARDS);
  const hasStack = visibleStack.length > 0;
  const isFeaturedVideo = featured.type === 'VIDEO' && Boolean(featured.videoSecureUrl);

  const offsetStepPx = viewportMode === 'mobile' ? 44 : viewportMode === 'tablet' ? 56 : 70;
  const tiltStepDeg = viewportMode === 'mobile' ? -4 : viewportMode === 'tablet' ? -6 : -8;

  return (
    <section
      id="testimonials"
      aria-labelledby="testimonials-heading"
      className="mt-20 scroll-mt-24 overflow-x-clip border-t border-border/80 pt-16"
    >
      <div className="max-w-2xl">
        <Badge variant="teal" className="px-3 py-1 text-xs font-semibold">
          Patient Stories
        </Badge>
        <h2
          id="testimonials-heading"
          className="mt-4 text-2xl font-bold tracking-tight text-navy sm:text-3xl"
        >
          Trusted experiences shared by real patients
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
          Verified stories and consultation journeys published with explicit patient consent.
        </p>
      </div>

      <div
        className={
          hasStack
            ? 'mt-8 grid items-center gap-8 lg:grid-cols-12 lg:gap-10'
            : 'mt-8'
        }
      >
        {/* Left column: Featured testimonial card (fixed height across quotes & media) */}
        <div className={hasStack ? 'lg:col-span-7' : 'mx-auto max-w-3xl'}>
          <article
            data-testid="featured-testimonial-card"
            data-testimonial-id={featured.id}
            className="relative flex h-[390px] flex-col justify-between overflow-hidden rounded-2xl border border-border/90 bg-card p-6 shadow-elevated sm:h-[400px] sm:p-7"
            style={{
              transition: reducedMotion
                ? 'none'
                : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1), opacity 450ms ease',
              transform: isEnteringFeatured
                ? 'translateX(28px) scale(0.98)'
                : 'translateX(0) scale(1)',
              opacity: isEnteringFeatured ? 0.45 : 1,
            }}
          >
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-primary" />

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-primary">
                    {isFeaturedVideo ? (
                      <Film className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Quote className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Featured Story
                  </span>
                </div>

                {isFeaturedVideo && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setActiveVideoItem(featured)}
                    aria-label={`Play video testimonial from ${featured.patientDisplayName}`}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Watch Video</span>
                  </Button>
                )}
              </div>

              {isFeaturedVideo && (
                <div className="relative mt-4 h-36 w-full shrink-0 overflow-hidden rounded-xl border border-border bg-navy">
                  {featured.videoThumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={featured.videoThumbnailUrl}
                      alt={`${featured.title} video thumbnail`}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <Film className="h-8 w-8" aria-hidden="true" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveVideoItem(featured)}
                    aria-label={`Open video player for ${featured.patientDisplayName}`}
                    className="group absolute inset-0 flex cursor-pointer items-center justify-center bg-navy/30 transition-colors hover:bg-navy/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform group-hover:scale-105">
                      <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              )}

              <h3 className="mt-4 line-clamp-2 shrink-0 text-lg font-bold leading-snug text-navy sm:text-xl">
                {featured.title}
              </h3>

              {featured.content && (
                <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto pr-1">
                  <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {featured.content}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 flex shrink-0 items-center gap-3.5 border-t border-border/80 pt-4">
              <PatientAvatar
                name={featured.patientDisplayName}
                avatarUrl={featured.patientAvatarUrl}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-navy">
                  {featured.patientDisplayName}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                  <Stethoscope
                    className="h-3.5 w-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {featured.doctorName ?? 'Verified Patient'}
                  </span>
                </div>
              </div>
            </div>
          </article>
        </div>

        {/* Right column (or below on mobile/tablet): Horizontal overlapping 3D card stack */}
        {hasStack && (
          <div className="lg:col-span-5">
            <div
              className="relative mx-auto h-[240px] w-full max-w-[330px] overflow-hidden sm:h-[270px] sm:max-w-[395px] lg:h-[330px] lg:max-w-none"
              style={{ perspective: '1100px' }}
            >
              <div
                role="region"
                aria-label="Queued patient testimonials"
                aria-busy={isAnimating}
                className="relative h-full w-full"
              >
                {visibleStack.map((item, stackIndex) => {
                  const isFront = stackIndex === 0;
                  const isHovered = hoveredStackId === item.id;
                  const translateX = stackIndex * offsetStepPx;
                  const translateY = isHovered ? -10 : stackIndex * 4;
                  const scale = 1 - stackIndex * 0.03;
                  const zIndex = MAX_VISIBLE_STACK_CARDS - stackIndex;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectStackedCard(item.id)}
                      onMouseEnter={() => setHoveredStackId(item.id)}
                      onMouseLeave={() =>
                        setHoveredStackId((prev) => (prev === item.id ? null : prev))
                      }
                      aria-label={`Show testimonial from ${item.patientDisplayName}`}
                      data-stack-index={stackIndex}
                      data-testimonial-id={item.id}
                      className={`group absolute left-0 top-1/2 flex h-[205px] w-[180px] -translate-y-1/2 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border bg-card p-3 text-left shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:h-[230px] sm:w-[210px] sm:p-4 lg:h-[270px] lg:w-[220px] ${
                        isFront
                          ? 'border-primary/50 shadow-elevated'
                          : 'border-border/90 hover:border-primary/45'
                      }`}
                      style={{
                        zIndex,
                        transformOrigin: 'left center',
                        transform: `translate3d(${translateX}px, calc(-50% + ${translateY}px), 0) scale(${scale}) rotateY(${tiltStepDeg}deg)`,
                        transition: reducedMotion
                          ? 'none'
                          : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms ease, box-shadow 200ms ease',
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className={`h-1 w-full rounded-full ${
                          isFront ? 'bg-primary' : 'bg-border group-hover:bg-primary/70'
                        }`}
                      />

                      {isFront ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                          <PatientAvatar
                            name={item.patientDisplayName}
                            avatarUrl={item.patientAvatarUrl}
                            sizeClass="h-14 w-14 sm:h-16 sm:w-16"
                            textClass="text-base sm:text-lg"
                          />
                          <span className="line-clamp-2 text-sm font-bold leading-snug text-navy sm:text-base">
                            {item.patientDisplayName}
                          </span>
                        </div>
                      ) : (
                        /* Exposed right strip keeps photo & name readable while stacked behind */
                        <div className="flex flex-1 flex-col items-end justify-center gap-2 text-right">
                          <PatientAvatar
                            name={item.patientDisplayName}
                            avatarUrl={item.patientAvatarUrl}
                            sizeClass="h-10 w-10"
                            textClass="text-xs"
                          />
                          <span className="line-clamp-2 w-12 text-[11px] font-bold leading-tight text-navy sm:w-14 sm:text-xs">
                            {item.patientDisplayName}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-end">
                        <span className="inline-flex h-1.5 w-8 rounded-full bg-primary/25 transition-colors group-hover:bg-primary" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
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
                <DialogTitle className="pr-6 text-navy">
                  {activeVideoItem.title}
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
