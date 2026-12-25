'use client';

import React from 'react';
import { CheckCircle2, Quote, Star, Stethoscope } from 'lucide-react';
import type { TestimonialStatus, TestimonialType } from '@hms/shared';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface TestimonialPreviewData {
  type: TestimonialType;
  patientDisplayName: string;
  title: string;
  content: string | null;
  doctorName: string | null;
  patientAvatarUrl: string | null;
  videoSecureUrl: string | null;
  videoThumbnailUrl: string | null;
  status: TestimonialStatus;
  isFeatured: boolean;
  consentConfirmed: boolean;
}

interface TestimonialPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: TestimonialPreviewData | null;
}

function getInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  return initials || 'PT';
}

export function TestimonialPreviewDialog({
  open,
  onOpenChange,
  item,
}: TestimonialPreviewDialogProps) {
  if (!item) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>Testimonial Preview</span>
            <Badge variant={item.status === 'PUBLISHED' ? 'success' : 'warning'}>
              {item.status}
            </Badge>
            {item.isFeatured && (
              <Badge variant="teal" className="gap-1">
                <Star className="h-3 w-3" />
                <span>Featured</span>
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Preview how this {item.type.toLowerCase()} testimonial appears on the public homepage.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 rounded-xl border border-border bg-background p-5">
          {item.type === 'VIDEO' && item.videoSecureUrl ? (
            <video
              controls
              playsInline
              preload="metadata"
              poster={item.videoThumbnailUrl ?? undefined}
              src={item.videoSecureUrl}
              className="aspect-video w-full rounded-lg border border-border bg-slate-950"
            />
          ) : item.type === 'VIDEO' ? (
            <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-sm text-muted-foreground">
              Upload and verify a video to preview playback.
            </div>
          ) : null}

          <div className="space-y-2">
            {item.type === 'TEXT' && (
              <Quote className="h-5 w-5 text-primary/70" aria-hidden="true" />
            )}
            <h3 className="text-lg font-bold text-navy">{item.title || 'Untitled Testimonial'}</h3>
            {item.content && (
              <p className="text-sm leading-relaxed text-muted-foreground">{item.content}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 pt-3">
            <div className="flex items-center gap-3">
              {item.patientAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.patientAvatarUrl}
                  alt={item.patientDisplayName}
                  className="h-10 w-10 rounded-full border border-border object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-xs font-bold text-primary">
                  {getInitials(item.patientDisplayName)}
                </div>
              )}
              <div>
                <div className="text-sm font-semibold text-navy">
                  {item.patientDisplayName || 'Patient'}
                </div>
                {item.doctorName && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Stethoscope className="h-3 w-3 text-primary" aria-hidden="true" />
                    <span>{item.doctorName}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2
                className={item.consentConfirmed ? 'h-4 w-4 text-primary' : 'h-4 w-4 text-warning'}
                aria-hidden="true"
              />
              <span>{item.consentConfirmed ? 'Consent confirmed' : 'Consent pending'}</span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
