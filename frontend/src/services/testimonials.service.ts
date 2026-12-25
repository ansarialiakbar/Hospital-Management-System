import type {
  AdminTestimonialsQueryInput,
  CreateTestimonialInput,
  OrphanCleanupResult,
  PaginatedResponse,
  PublicTestimonialItem,
  TestimonialItem,
  TestimonialUploadSignatureInput,
  TestimonialUploadSignatureResponse,
  UpdateTestimonialInput,
  VerifiedTestimonialVideoAsset,
  VerifyTestimonialUploadInput,
} from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

function buildQuery(params: Partial<AdminTestimonialsQueryInput>): string {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.type) sp.set('type', params.type);
  if (params.status) sp.set('status', params.status);
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export interface CloudinaryUploadResponse {
  public_id: string;
  version: string | number;
  signature: string;
  secure_url?: string;
}

const CHUNK_SIZE_BYTES = 6 * 1024 * 1024;

function sendCloudinaryXhrChunk(params: {
  fileChunk: Blob;
  fileName: string;
  auth: TestimonialUploadSignatureResponse;
  uniqueUploadId: string;
  startByte: number;
  totalBytes: number;
  isChunked: boolean;
  onActiveXhr: (xhr: XMLHttpRequest | null) => void;
  onProgressBytes: (loadedInChunk: number) => void;
}): Promise<CloudinaryUploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    params.onActiveXhr(xhr);
    xhr.open('POST', params.auth.uploadUrl, true);

    if (params.isChunked) {
      const endByte = params.startByte + params.fileChunk.size - 1;
      xhr.setRequestHeader('X-Unique-Upload-Id', params.uniqueUploadId);
      xhr.setRequestHeader(
        'Content-Range',
        `bytes ${params.startByte}-${endByte}/${params.totalBytes}`,
      );
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        params.onProgressBytes(evt.loaded);
      }
    };

    xhr.onload = () => {
      params.onActiveXhr(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as CloudinaryUploadResponse;
          if (!parsed.public_id || parsed.version === undefined || !parsed.signature) {
            reject(new Error('Incomplete upload confirmation returned by Cloudinary'));
            return;
          }
          resolve(parsed);
        } catch {
          reject(new Error('Invalid response returned by Cloudinary'));
        }
      } else {
        let message = `Cloudinary upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: { message?: string } };
          if (parsed?.error?.message) {
            message = parsed.error.message;
          }
        } catch {
          // keep generic HTTP failure message
        }
        reject(new Error(message));
      }
    };

    xhr.onerror = () => {
      params.onActiveXhr(null);
      reject(new Error('Network error during direct upload to Cloudinary'));
    };

    xhr.onabort = () => {
      params.onActiveXhr(null);
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };

    const formData = new FormData();
    formData.append('api_key', params.auth.apiKey);
    formData.append('timestamp', String(params.auth.timestamp));
    formData.append('signature', params.auth.signature);
    formData.append('public_id', params.auth.publicId);
    formData.append('overwrite', 'false');
    formData.append('allowed_formats', params.auth.allowedFormats.join(','));
    formData.append('file', params.fileChunk, params.fileName);

    xhr.send(formData);
  });
}

export function uploadVideoDirectlyToCloudinary(params: {
  file: File;
  auth: TestimonialUploadSignatureResponse;
  onProgress: (percent: number) => void;
  registerAbort: (abortFn: () => void) => void;
}): Promise<CloudinaryUploadResponse> {
  const { file, auth, onProgress, registerAbort } = params;
  const totalBytes = file.size;
  const isChunked = totalBytes > CHUNK_SIZE_BYTES;
  const uniqueUploadId = `hms-${auth.intentId}-${Date.now()}`;

  let cancelled = false;
  let activeXhr: XMLHttpRequest | null = null;

  registerAbort(() => {
    cancelled = true;
    activeXhr?.abort();
  });

  return (async () => {
    if (!isChunked) {
      return sendCloudinaryXhrChunk({
        fileChunk: file,
        fileName: file.name,
        auth,
        uniqueUploadId,
        startByte: 0,
        totalBytes,
        isChunked: false,
        onActiveXhr: (xhr) => {
          activeXhr = xhr;
        },
        onProgressBytes: (loaded) => {
          const pct = Math.min(100, Math.round((loaded / Math.max(totalBytes, 1)) * 100));
          onProgress(pct);
        },
      });
    }

    let offset = 0;
    let lastResponse: CloudinaryUploadResponse | null = null;

    while (offset < totalBytes) {
      if (cancelled) {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      const nextOffset = Math.min(offset + CHUNK_SIZE_BYTES, totalBytes);
      const chunk = file.slice(offset, nextOffset);
      const baseOffset = offset;

      lastResponse = await sendCloudinaryXhrChunk({
        fileChunk: chunk,
        fileName: file.name,
        auth,
        uniqueUploadId,
        startByte: baseOffset,
        totalBytes,
        isChunked: true,
        onActiveXhr: (xhr) => {
          activeXhr = xhr;
        },
        onProgressBytes: (loadedInChunk) => {
          const overall = Math.min(totalBytes, baseOffset + loadedInChunk);
          const pct = Math.min(100, Math.round((overall / Math.max(totalBytes, 1)) * 100));
          onProgress(pct);
        },
      });

      offset = nextOffset;
    }

    if (!lastResponse) {
      throw new Error('Chunked upload completed without confirmation');
    }
    return lastResponse;
  })();
}

export const testimonialsService = {
  listPublic(options: { featured?: boolean; limit?: number } = {}) {
    const sp = new URLSearchParams();
    if (options.featured) sp.set('featured', 'true');
    if (options.limit) sp.set('limit', String(options.limit));
    const qs = sp.toString();
    return apiFetch<PublicTestimonialItem[]>(`/public/testimonials${qs ? `?${qs}` : ''}`, {
      skipAuthRefresh: true,
    });
  },

  listFeaturedPublic(limit = 6) {
    return apiFetch<PublicTestimonialItem[]>(`/public/testimonials/featured?limit=${limit}`, {
      skipAuthRefresh: true,
    });
  },

  listAdmin(params: Partial<AdminTestimonialsQueryInput> = {}) {
    return apiFetch<PaginatedResponse<TestimonialItem>>(
      `/admin/testimonials${buildQuery(params)}`,
    );
  },

  requestUploadSignature(input: TestimonialUploadSignatureInput) {
    return apiFetch<TestimonialUploadSignatureResponse>('/admin/testimonials/upload-signature', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  verifyUpload(input: VerifyTestimonialUploadInput) {
    return apiFetch<VerifiedTestimonialVideoAsset>('/admin/testimonials/verify-upload', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  createTestimonial(input: CreateTestimonialInput) {
    return apiFetch<TestimonialItem>('/admin/testimonials', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateTestimonial(id: string, input: UpdateTestimonialInput) {
    return apiFetch<TestimonialItem>(`/admin/testimonials/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteTestimonial(id: string) {
    return apiFetch<{ deleted: true }>(`/admin/testimonials/${id}`, {
      method: 'DELETE',
    });
  },

  cleanupOrphans() {
    return apiFetch<OrphanCleanupResult>('/admin/testimonials/cleanup-orphans', {
      method: 'POST',
    });
  },
};
