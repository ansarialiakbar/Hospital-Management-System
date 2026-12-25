'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_SOURCE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ENCODED_DATA_URL_LENGTH = 600_000;
const MAX_DIMENSION_PX = 512;

interface ProfilePhotoUploadProps {
  id?: string;
  doctorName: string;
  value: string;
  onChange: (nextPhotoUrl: string) => void;
  onError?: (message: string) => void;
}

function getInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return initials || 'DR';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageForProfile(file: File): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    if (rawDataUrl.length <= MAX_ENCODED_DATA_URL_LENGTH) {
      return rawDataUrl;
    }
    throw new Error('Selected image is too large. Please pick a smaller image.');
  }

  const probeCanvas = document.createElement('canvas');
  const hasCanvas2d = (() => {
    try {
      return Boolean(probeCanvas.getContext('2d'));
    } catch {
      return false;
    }
  })();

  if (!hasCanvas2d) {
    if (rawDataUrl.length <= MAX_ENCODED_DATA_URL_LENGTH) {
      return rawDataUrl;
    }
    throw new Error('Selected image is too large. Please pick a smaller image.');
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: string) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const fallbackTimer = setTimeout(() => finish(rawDataUrl), 1500);
    const img = new Image();
    img.onload = () => {
      clearTimeout(fallbackTimer);
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        finish(rawDataUrl);
        return;
      }

      const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        finish(rawDataUrl);
        return;
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      let encoded = canvas.toDataURL(outputMime, 0.85);
      if (encoded.length > MAX_ENCODED_DATA_URL_LENGTH) {
        encoded = canvas.toDataURL('image/jpeg', 0.72);
      }
      finish(encoded.length < rawDataUrl.length ? encoded : rawDataUrl);
    };
    img.onerror = () => {
      clearTimeout(fallbackTimer);
      finish(rawDataUrl);
    };
    img.src = rawDataUrl;
  });
}

export function ProfilePhotoUpload({
  id = 'doc-photo-upload',
  doctorName,
  value,
  onChange,
  onError,
}: ProfilePhotoUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setPreviewError(false);
  }, [value]);

  const reportError = (msg: string) => {
    setValidationError(msg);
    onError?.(msg);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setValidationError(null);

    if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      reportError('Please choose a PNG, JPG, or WebP image from your gallery.');
      return;
    }

    if (file.size > MAX_SOURCE_FILE_BYTES) {
      reportError('Selected photo is too large. Please pick an image under 10 MB.');
      return;
    }

    setIsProcessing(true);
    try {
      const dataUrl = await optimizeImageForProfile(file);
      if (dataUrl.length > MAX_ENCODED_DATA_URL_LENGTH) {
        reportError('Image could not be compressed small enough. Please choose another photo.');
        return;
      }
      setPreviewError(false);
      onChange(dataUrl);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Unable to process selected photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-input bg-background px-3 py-2.5">
        {value && !previewError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value}
            alt={doctorName ? `${doctorName} profile photo` : 'Doctor profile photo'}
            onError={() => setPreviewError(true)}
            className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover"
          />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-bold text-primary">
            {getInitials(doctorName)}
          </div>
        )}

        <input
          ref={fileInputRef}
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Upload profile photo from gallery"
          onChange={(e) => void handleFileChange(e)}
        />

        <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            {value ? 'Photo ready (click Save below to update)' : 'PNG, JPG, or WebP from gallery'}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
            >
              {isProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              <span>{value ? 'Change Photo' : 'Upload from Gallery'}</span>
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={isProcessing}
                onClick={() => {
                  setValidationError(null);
                  onChange('');
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {validationError && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {validationError}
        </p>
      )}
    </div>
  );
}
