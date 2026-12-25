'use client';

import React, { useEffect, useState } from 'react';
import { Eye, FileText, Save, Video } from 'lucide-react';
import {
  createTestimonialSchema,
  updateTestimonialSchema,
  type TestimonialItem,
  type TestimonialStatus,
  type TestimonialType,
  type VerifiedTestimonialVideoAsset,
} from '@hms/shared';
import { useToast } from '@/components/ToastProvider';
import { CloudinaryVideoUploader } from '@/components/admin/CloudinaryVideoUploader';
import type { TestimonialPreviewData } from '@/components/admin/TestimonialPreviewDialog';
import { ProfilePhotoUpload } from '@/components/doctor/ProfilePhotoUpload';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiClientError, type FieldErrorMap } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { testimonialsService } from '@/services/testimonials.service';

interface TestimonialFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: TestimonialItem | null;
  onSaved: (saved: TestimonialItem) => void;
  onPreview: (previewData: TestimonialPreviewData) => void;
}

export function TestimonialFormDialog({
  open,
  onOpenChange,
  editingItem,
  onSaved,
  onPreview,
}: TestimonialFormDialogProps) {
  const toast = useToast();
  const isEditing = Boolean(editingItem);

  const [type, setType] = useState<TestimonialType>('TEXT');
  const [patientDisplayName, setPatientDisplayName] = useState('');
  const [title, setTitle] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [patientAvatarUrl, setPatientAvatarUrl] = useState('');
  const [content, setContent] = useState('');
  const [videoThumbnailUrl, setVideoThumbnailUrl] = useState('');
  const [status, setStatus] = useState<TestimonialStatus>('DRAFT');
  const [isFeatured, setIsFeatured] = useState(false);
  const [displayOrder, setDisplayOrder] = useState('0');
  const [consentConfirmed, setConsentConfirmed] = useState(false);

  const [verifiedVideo, setVerifiedVideo] = useState<VerifiedTestimonialVideoAsset | null>(null);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFieldErrors({});
    setVerifiedVideo(null);
    setIsUploadingVideo(false);

    if (editingItem) {
      setType(editingItem.type);
      setPatientDisplayName(editingItem.patientDisplayName);
      setTitle(editingItem.title);
      setDoctorName(editingItem.doctorName ?? '');
      setPatientAvatarUrl(editingItem.patientAvatarUrl ?? '');
      setContent(editingItem.content ?? '');
      setVideoThumbnailUrl(editingItem.videoThumbnailUrl ?? '');
      setStatus(editingItem.status);
      setIsFeatured(editingItem.isFeatured);
      setDisplayOrder(String(editingItem.displayOrder));
      setConsentConfirmed(editingItem.consentConfirmed);
    } else {
      setType('TEXT');
      setPatientDisplayName('');
      setTitle('');
      setDoctorName('');
      setPatientAvatarUrl('');
      setContent('');
      setVideoThumbnailUrl('');
      setStatus('DRAFT');
      setIsFeatured(false);
      setDisplayOrder('0');
      setConsentConfirmed(false);
    }
  }, [editingItem, open]);

  const handleTriggerPreview = () => {
    onPreview({
      type,
      patientDisplayName: patientDisplayName.trim() || 'Patient',
      title: title.trim() || 'Patient Story',
      content: content.trim() || null,
      doctorName: doctorName.trim() || null,
      patientAvatarUrl: patientAvatarUrl.trim() || null,
      videoSecureUrl:
        verifiedVideo?.videoSecureUrl ?? editingItem?.videoSecureUrl ?? null,
      videoThumbnailUrl:
        videoThumbnailUrl.trim() ||
        verifiedVideo?.videoThumbnailUrl ||
        editingItem?.videoThumbnailUrl ||
        null,
      status,
      isFeatured,
      consentConfirmed,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingVideo) {
      setError('Please wait for the active video upload to finish before saving.');
      return;
    }

    setError(null);
    setFieldErrors({});

    if (isEditing && editingItem) {
      const parsed = updateTestimonialSchema.safeParse({
        patientDisplayName,
        title,
        content,
        doctorName,
        patientAvatarUrl,
        uploadIntentId: verifiedVideo?.intentId ?? undefined,
        videoThumbnailUrl: videoThumbnailUrl || undefined,
        status,
        isFeatured,
        displayOrder: Number(displayOrder || 0),
        consentConfirmed,
      });

      if (!parsed.success) {
        const errs = parsed.error.flatten().fieldErrors as FieldErrorMap;
        setFieldErrors(errs);
        const firstMsg = Object.values(errs).flat()[0] ?? 'Please fix the highlighted fields.';
        setError(firstMsg);
        toast.error('Validation failed', firstMsg);
        return;
      }

      if (parsed.data.status === 'PUBLISHED' && !consentConfirmed) {
        setError('Explicit patient consent must be confirmed before publishing.');
        return;
      }

      setIsSaving(true);
      try {
        const saved = await testimonialsService.updateTestimonial(editingItem.id, parsed.data);
        toast.success('Testimonial updated');
        onSaved(saved);
        onOpenChange(false);
      } catch (err) {
        const msg =
          err instanceof ApiClientError ? err.getReadableMessage() : 'Failed to update testimonial';
        if (err instanceof ApiClientError) setFieldErrors(err.getFieldErrors());
        setError(msg);
        toast.error('Save failed', msg);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const parsed = createTestimonialSchema.safeParse({
      type,
      patientDisplayName,
      title,
      content,
      doctorName,
      patientAvatarUrl,
      uploadIntentId: type === 'VIDEO' ? (verifiedVideo?.intentId ?? null) : null,
      videoThumbnailUrl: type === 'VIDEO' ? (videoThumbnailUrl || null) : null,
      status,
      isFeatured,
      displayOrder: Number(displayOrder || 0),
      consentConfirmed,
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
      const created = await testimonialsService.createTestimonial(parsed.data);
      toast.success('Testimonial created');
      onSaved(created);
      onOpenChange(false);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.getReadableMessage() : 'Failed to create testimonial';
      if (err instanceof ApiClientError) setFieldErrors(err.getFieldErrors());
      setError(msg);
      toast.error('Save failed', msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isSaving && !isUploadingVideo && onOpenChange(next)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Testimonial' : 'Add Patient Testimonial'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Update details, replace video securely, or change publication status.'
              : 'Create a text quote or upload a consented patient video directly to Cloudinary.'}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Testimonial Type Switch */}
          <div>
            <Label className="mb-1.5 block">Testimonial Type</Label>
            {isEditing ? (
              <Badge variant={type === 'VIDEO' ? 'teal' : 'neutral'} className="gap-1.5 px-3 py-1">
                {type === 'VIDEO' ? <Video className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                <span>{type}</span>
              </Badge>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    { id: 'TEXT', label: 'Text Testimonial', icon: FileText },
                    { id: 'VIDEO', label: 'Video Testimonial', icon: Video },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon;
                  const active = type === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        setType(option.id);
                        setError(null);
                        setFieldErrors({});
                      }}
                      className={cn(
                        'flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors',
                        active
                          ? 'border-primary bg-accent text-navy shadow-sm'
                          : 'border-border bg-background text-muted-foreground hover:bg-muted/60',
                      )}
                    >
                      <Icon className={cn('h-4 w-4', active && 'text-primary')} />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Patient Display Name"
              htmlFor="testimonial-patient-name"
              required
              error={fieldErrors.patientDisplayName?.[0]}
            >
              <Input
                id="testimonial-patient-name"
                type="text"
                required
                value={patientDisplayName}
                onChange={(e) => setPatientDisplayName(e.target.value)}
                placeholder="e.g. Rohan M."
              />
            </FormField>

            <FormField
              label="Doctor / Specialization (Optional)"
              htmlFor="testimonial-doctor-name"
              error={fieldErrors.doctorName?.[0]}
            >
              <Input
                id="testimonial-doctor-name"
                type="text"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="e.g. Dr. Ali Akbar · Cardiology"
              />
            </FormField>
          </div>

          <FormField
            label="Testimonial Title"
            htmlFor="testimonial-title"
            required
            error={fieldErrors.title?.[0]}
          >
            <Input
              id="testimonial-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Smooth online booking and zero waiting room stress"
            />
          </FormField>

          <FormField
            label="Patient Avatar / Photo (Optional)"
            htmlFor="testimonial-avatar-upload"
            error={fieldErrors.patientAvatarUrl?.[0]}
          >
            <ProfilePhotoUpload
              id="testimonial-avatar-upload"
              doctorName={patientDisplayName || 'Patient'}
              value={patientAvatarUrl}
              onChange={setPatientAvatarUrl}
              onError={(msg) => setError(msg)}
            />
          </FormField>

          {type === 'TEXT' ? (
            <FormField
              label="Testimonial Content"
              htmlFor="testimonial-content"
              required
              error={fieldErrors.content?.[0]}
            >
              <Textarea
                id="testimonial-content"
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Share the patient's quote in their own words (no private medical details)."
              />
            </FormField>
          ) : (
            <div className="space-y-4">
              <FormField
                label="Video Upload (Direct to Cloudinary)"
                error={fieldErrors.uploadIntentId?.[0]}
              >
                <CloudinaryVideoUploader
                  existingVideo={
                    editingItem?.type === 'VIDEO' && editingItem.videoSecureUrl
                      ? {
                          videoSecureUrl: editingItem.videoSecureUrl,
                          videoThumbnailUrl: editingItem.videoThumbnailUrl,
                          videoFormat: editingItem.videoFormat,
                          videoSizeBytes: editingItem.videoSizeBytes,
                          videoDuration: editingItem.videoDuration,
                        }
                      : null
                  }
                  verifiedAsset={verifiedVideo}
                  onVerified={(asset) => {
                    setVerifiedVideo(asset);
                    if (!videoThumbnailUrl) {
                      setVideoThumbnailUrl(asset.videoThumbnailUrl);
                    }
                  }}
                  onClearReplacement={() => setVerifiedVideo(null)}
                  onBusyChange={setIsUploadingVideo}
                />
              </FormField>

              <FormField
                label="Video Description (Optional)"
                htmlFor="testimonial-video-desc"
                error={fieldErrors.content?.[0]}
              >
                <Textarea
                  id="testimonial-video-desc"
                  rows={2}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Short context displayed with the video testimonial."
                />
              </FormField>

              <FormField
                label="Video Thumbnail / Poster URL (Optional)"
                htmlFor="testimonial-thumb-url"
                hint="Auto-filled from Cloudinary after verification; override only if needed."
                error={fieldErrors.videoThumbnailUrl?.[0]}
              >
                <Input
                  id="testimonial-thumb-url"
                  type="url"
                  value={videoThumbnailUrl}
                  onChange={(e) => setVideoThumbnailUrl(e.target.value)}
                  placeholder="https://res.cloudinary.com/..."
                />
              </FormField>
            </div>
          )}

          <div className="grid gap-4 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-2">
            <FormField label="Publication Status" htmlFor="testimonial-status">
              <select
                id="testimonial-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TestimonialStatus)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="DRAFT">Draft (Hidden from public)</option>
                <option value="PUBLISHED">Published (Live on homepage)</option>
              </select>
            </FormField>

            <FormField
              label="Display Order"
              htmlFor="testimonial-order"
              hint="Lower numbers appear earlier."
            >
              <Input
                id="testimonial-order"
                type="number"
                min={0}
                max={9999}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
              />
            </FormField>

            <div className="flex items-center gap-2.5 sm:col-span-2">
              <Checkbox
                id="testimonial-featured"
                checked={isFeatured}
                onCheckedChange={(checked) => setIsFeatured(checked === true)}
              />
              <Label htmlFor="testimonial-featured" className="cursor-pointer font-normal">
                Mark as Featured testimonial (highlighted prominently on homepage)
              </Label>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id="testimonial-consent"
                  checked={consentConfirmed}
                  onCheckedChange={(checked) => setConsentConfirmed(checked === true)}
                />
                <Label
                  htmlFor="testimonial-consent"
                  className="cursor-pointer text-xs leading-relaxed text-navy"
                >
                  I confirm the patient gave explicit permission for public testimonial display and
                  that no private medical records or sensitive health data are included.
                </Label>
              </div>
              {fieldErrors.consentConfirmed?.[0] && (
                <p className="text-xs font-medium text-destructive">
                  {fieldErrors.consentConfirmed[0]}
                </p>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleTriggerPreview}
              disabled={isSaving}
            >
              <Eye className="h-4 w-4" />
              <span>Preview</span>
            </Button>
            <Button type="submit" disabled={isSaving || isUploadingVideo}>
              <Save className="h-4 w-4" />
              <span>{isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Testimonial'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
