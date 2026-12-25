'use client';

import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileVideo,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  ALLOWED_TESTIMONIAL_VIDEO_MIME_TYPES,
  type VerifiedTestimonialVideoAsset,
} from '@hms/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  testimonialsService,
  uploadVideoDirectlyToCloudinary,
} from '@/services/testimonials.service';

const DEFAULT_MAX_VIDEO_MB = 20;
const ALLOWED_EXTENSIONS = /\.(mp4|mov|webm)$/i;

export interface ExistingVideoSnapshot {
  videoSecureUrl: string;
  videoThumbnailUrl: string | null;
  videoFormat: string | null;
  videoSizeBytes: number | null;
  videoDuration: number | null;
}

interface CloudinaryVideoUploaderProps {
  maxVideoMb?: number;
  existingVideo?: ExistingVideoSnapshot | null;
  verifiedAsset: VerifiedTestimonialVideoAsset | null;
  onVerified: (asset: VerifiedTestimonialVideoAsset) => void;
  onClearReplacement?: () => void;
  onBusyChange?: (busy: boolean) => void;
}

type UploadPhase = 'idle' | 'selected' | 'authorizing' | 'uploading' | 'verifying' | 'verified' | 'error';

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveVideoMimeType(file: File): 'video/mp4' | 'video/quicktime' | 'video/webm' | null {
  const mime = file.type.toLowerCase();
  if ((ALLOWED_TESTIMONIAL_VIDEO_MIME_TYPES as readonly string[]).includes(mime)) {
    return mime as 'video/mp4' | 'video/quicktime' | 'video/webm';
  }
  if (/\.mp4$/i.test(file.name)) return 'video/mp4';
  if (/\.mov$/i.test(file.name)) return 'video/quicktime';
  if (/\.webm$/i.test(file.name)) return 'video/webm';
  return null;
}

export function CloudinaryVideoUploader({
  maxVideoMb = DEFAULT_MAX_VIDEO_MB,
  existingVideo = null,
  verifiedAsset,
  onVerified,
  onClearReplacement,
  onBusyChange,
}: CloudinaryVideoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<(() => void) | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<UploadPhase>(verifiedAsset ? 'verified' : 'idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isReplacingExisting, setIsReplacingExisting] = useState(false);

  const maxBytes = maxVideoMb * 1024 * 1024;
  const isBusy = phase === 'authorizing' || phase === 'uploading' || phase === 'verifying';

  const setBusy = (nextPhase: UploadPhase) => {
    setPhase(nextPhase);
    onBusyChange?.(
      nextPhase === 'authorizing' || nextPhase === 'uploading' || nextPhase === 'verifying',
    );
  };

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    setErrorMessage(null);

    const resolvedMime = resolveVideoMimeType(file);
    if (!resolvedMime || (!file.type && !ALLOWED_EXTENSIONS.test(file.name))) {
      setSelectedFile(null);
      setBusy('error');
      setErrorMessage('Unsupported video format. Please select an MP4, MOV, or WebM file.');
      return;
    }

    if (file.size <= 0) {
      setSelectedFile(null);
      setBusy('error');
      setErrorMessage('Selected video file is empty.');
      return;
    }

    if (file.size > maxBytes) {
      setSelectedFile(null);
      setBusy('error');
      setErrorMessage(`Video exceeds the ${maxVideoMb} MB limit (${formatFileSize(file.size)} selected).`);
      return;
    }

    setSelectedFile(file);
    setProgress(0);
    setBusy('selected');
  };

  const handleStartUpload = async () => {
    if (!selectedFile || isBusy) return;
    const contentType = resolveVideoMimeType(selectedFile);
    if (!contentType) {
      setErrorMessage('Unsupported video format. Please select MP4, MOV, or WebM.');
      setBusy('error');
      return;
    }

    setErrorMessage(null);
    setProgress(0);
    setBusy('authorizing');

    try {
      const auth = await testimonialsService.requestUploadSignature({
        fileName: selectedFile.name,
        contentType,
        fileSizeBytes: selectedFile.size,
      });

      if (selectedFile.size > auth.maxFileSizeBytes) {
        throw new Error(
          `Video exceeds server limit (${Math.round(auth.maxFileSizeBytes / (1024 * 1024))} MB max).`,
        );
      }

      setBusy('uploading');
      const cloudinaryRes = await uploadVideoDirectlyToCloudinary({
        file: selectedFile,
        auth,
        onProgress: setProgress,
        registerAbort: (abortFn) => {
          abortRef.current = abortFn;
        },
      });

      setBusy('verifying');
      setProgress(100);
      const verified = await testimonialsService.verifyUpload({
        intentId: auth.intentId,
        publicId: cloudinaryRes.public_id,
        version: String(cloudinaryRes.version),
        signature: cloudinaryRes.signature,
      });

      setBusy('verified');
      setIsReplacingExisting(false);
      onVerified(verified);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setProgress(0);
        setBusy('selected');
        setErrorMessage('Upload cancelled. Click Upload Video to retry or pick a different file.');
        return;
      }

      const msg =
        err instanceof ApiClientError
          ? err.getReadableMessage()
          : err instanceof Error
            ? err.message
            : 'Video upload failed. Please try again.';
      setErrorMessage(msg);
      setBusy('error');
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancelUpload = () => {
    abortRef.current?.();
  };

  const activePreview = verifiedAsset
    ? {
        url: verifiedAsset.videoSecureUrl,
        poster: verifiedAsset.videoThumbnailUrl,
        format: verifiedAsset.videoFormat,
        sizeBytes: verifiedAsset.videoSizeBytes,
        duration: verifiedAsset.videoDuration,
      }
    : existingVideo && !isReplacingExisting
      ? {
          url: existingVideo.videoSecureUrl,
          poster: existingVideo.videoThumbnailUrl,
          format: existingVideo.videoFormat,
          sizeBytes: existingVideo.videoSizeBytes,
          duration: existingVideo.videoDuration,
        }
      : null;

  if (activePreview) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-navy">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            <span>{verifiedAsset ? 'Video Verified on Cloudinary' : 'Current Video Asset'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activePreview.format && (
              <Badge variant="neutral" className="uppercase">
                {activePreview.format}
              </Badge>
            )}
            {activePreview.sizeBytes !== null && (
              <Badge variant="neutral">{formatFileSize(activePreview.sizeBytes)}</Badge>
            )}
            {activePreview.duration !== null && (
              <Badge variant="teal">{Math.round(activePreview.duration)}s</Badge>
            )}
          </div>
        </div>

        <video
          controls
          playsInline
          preload="metadata"
          poster={activePreview.poster ?? undefined}
          src={activePreview.url}
          className="aspect-video w-full rounded-lg border border-border bg-slate-950"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {verifiedAsset
              ? 'Ready to save. Previous video (if editing) will be removed after save succeeds.'
              : 'Upload a new video only if you want to replace this asset.'}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setIsReplacingExisting(true);
              setSelectedFile(null);
              setProgress(0);
              setErrorMessage(null);
              setBusy('idle');
              onClearReplacement?.();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Replace Video</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        role="region"
        aria-label="Video file dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!isBusy) {
            handleFilePicked(e.dataTransfer.files?.[0]);
          }
        }}
        className={cn(
          'rounded-xl border-2 border-dashed p-5 text-center transition-colors',
          isDragging ? 'border-primary bg-accent/40' : 'border-border bg-muted/20',
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          className="sr-only"
          aria-label="Select video file"
          disabled={isBusy}
          onChange={(e) => {
            handleFilePicked(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-accent text-primary">
          <UploadCloud className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="mt-2.5 text-sm font-semibold text-navy">
          Drag &amp; drop a patient video here
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Supported formats: MP4, MOV, WebM · Max size: {maxVideoMb} MB · Direct upload to Cloudinary
        </p>

        <div className="mt-4 flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen className="h-4 w-4" />
            <span>Browse Files</span>
          </Button>
        </div>
      </div>

      {selectedFile && (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileVideo className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-navy">{selectedFile.name}</div>
                <div className="text-xs text-muted-foreground">
                  {formatFileSize(selectedFile.size)}
                  {phase === 'authorizing' && ' · Requesting authorization...'}
                  {phase === 'uploading' && ` · Uploading directly (${progress}%)`}
                  {phase === 'verifying' && ' · Verifying asset with server...'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {phase === 'selected' && (
                <Button type="button" size="sm" onClick={() => void handleStartUpload()}>
                  <UploadCloud className="h-4 w-4" />
                  <span>Upload Video</span>
                </Button>
              )}

              {phase === 'error' && (
                <Button type="button" size="sm" onClick={() => void handleStartUpload()}>
                  <RotateCcw className="h-4 w-4" />
                  <span>Retry Upload</span>
                </Button>
              )}

              {phase === 'uploading' && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleCancelUpload}
                >
                  <X className="h-4 w-4" />
                  <span>Cancel Upload</span>
                </Button>
              )}
            </div>
          </div>

          {(isBusy || progress > 0) && (
            <div className="space-y-1">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full bg-primary transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="text-right text-[11px] font-medium tabular-nums text-muted-foreground">
                {progress}%
              </div>
            </div>
          )}
        </div>
      )}

      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
