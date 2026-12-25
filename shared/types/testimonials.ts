export const TESTIMONIAL_TYPES = ['TEXT', 'VIDEO'] as const;
export type TestimonialType = (typeof TESTIMONIAL_TYPES)[number];

export const TESTIMONIAL_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export type TestimonialStatus = (typeof TESTIMONIAL_STATUSES)[number];

export const ALLOWED_TESTIMONIAL_VIDEO_FORMATS = ['mp4', 'mov', 'webm'] as const;
export type TestimonialVideoFormat = (typeof ALLOWED_TESTIMONIAL_VIDEO_FORMATS)[number];

export const ALLOWED_TESTIMONIAL_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const;

export interface TestimonialItem {
  id: string;
  type: TestimonialType;
  patientDisplayName: string;
  title: string;
  content: string | null;
  doctorName: string | null;
  patientAvatarUrl: string | null;
  videoProvider: string | null;
  videoPublicId: string | null;
  videoSecureUrl: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: number | null;
  videoFormat: string | null;
  videoSizeBytes: number | null;
  videoWidth: number | null;
  videoHeight: number | null;
  status: TestimonialStatus;
  isFeatured: boolean;
  displayOrder: number;
  consentConfirmed: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicTestimonialItem {
  id: string;
  type: TestimonialType;
  patientDisplayName: string;
  title: string;
  content: string | null;
  doctorName: string | null;
  patientAvatarUrl: string | null;
  videoSecureUrl: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: number | null;
  videoFormat: string | null;
  videoWidth: number | null;
  videoHeight: number | null;
  isFeatured: boolean;
  displayOrder: number;
  publishedAt: string | null;
}

export interface TestimonialUploadSignatureResponse {
  intentId: string;
  cloudName: string;
  apiKey: string;
  uploadUrl: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  allowedFormats: string[];
  maxFileSizeBytes: number;
  expiresAt: string;
}

export interface VerifiedTestimonialVideoAsset {
  intentId: string;
  videoProvider: 'cloudinary';
  videoPublicId: string;
  videoSecureUrl: string;
  videoThumbnailUrl: string;
  videoDuration: number | null;
  videoFormat: string;
  videoSizeBytes: number;
  videoWidth: number | null;
  videoHeight: number | null;
}

export interface OrphanCleanupResult {
  scannedCount: number;
  cleanedCount: number;
  failedCount: number;
}
