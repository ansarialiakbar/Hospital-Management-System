import crypto from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';
import { ALLOWED_TESTIMONIAL_VIDEO_FORMATS } from '@hms/shared';
import { getCloudinaryConfig } from '../../config/env';
import { AppError, BadRequestError } from '../../utils/errors';

export interface SignedUploadParams {
  cloudName: string;
  apiKey: string;
  uploadUrl: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  allowedFormats: string[];
  maxFileSizeBytes: number;
}

export interface CloudinaryVideoResource {
  publicId: string;
  version: string;
  resourceType: string;
  format: string;
  bytes: number;
  duration: number | null;
  width: number | null;
  height: number | null;
  secureUrl: string;
  thumbnailUrl: string;
}

function assertConfigured() {
  const cfg = getCloudinaryConfig();
  if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
    throw new AppError(
      503,
      'MEDIA_PROVIDER_UNCONFIGURED',
      'Cloudinary video storage credentials are not configured on the server',
    );
  }
  return cfg;
}

export function buildCloudinarySignature(
  params: Record<string, string | number>,
  apiSecret: string,
): string {
  const canonical = Object.keys(params)
    .sort()
    .filter((key) => params[key] !== '' && params[key] !== undefined && params[key] !== null)
    .map((key) => `${key}=${params[key]}`)
    .join('&');

  return crypto.createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}

export function verifyCloudinaryResponseSignature(params: {
  publicId: string;
  version: string;
  signature: string;
  apiSecret: string;
}): boolean {
  const expectedHex = crypto
    .createHash('sha1')
    .update(`public_id=${params.publicId}&version=${params.version}${params.apiSecret}`)
    .digest('hex');

  const actual = Buffer.from(params.signature.trim().toLowerCase(), 'utf8');
  const expected = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (actual.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(actual, expected);
}

export function buildPosterThumbnailUrl(
  cloudName: string,
  publicId: string,
  version?: string | null,
): string {
  const cleanId = publicId
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const versionSegment = version ? `v${encodeURIComponent(version)}/` : '';
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/video/upload/so_auto,f_jpg,q_auto,w_800/${versionSegment}${cleanId}.jpg`;
}

async function fetchCloudinary(url: string, init: RequestInit): Promise<globalThis.Response> {
  // Node 20's default Happy Eyeballs (250ms per address) times out against dual-stack endpoints in Docker on Windows.
  dns.setDefaultResultOrder('ipv4first');
  net.setDefaultAutoSelectFamily?.(false);

  try {
    return await fetch(url, init);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach Cloudinary API';
    throw new AppError(
      502,
      'MEDIA_PROVIDER_UNREACHABLE',
      `Could not verify media with Cloudinary (${message}). Please retry in a moment.`,
    );
  }
}

export class CloudinaryClient {
  createSignedVideoUpload(publicId: string, timestamp = Math.floor(Date.now() / 1000)): SignedUploadParams {
    const cfg = assertConfigured();
    const allowedFormats = [...ALLOWED_TESTIMONIAL_VIDEO_FORMATS];
    const paramsToSign = {
      allowed_formats: allowedFormats.join(','),
      overwrite: 'false',
      public_id: publicId,
      timestamp,
    };

    const signature = buildCloudinarySignature(paramsToSign, cfg.apiSecret);

    return {
      cloudName: cfg.cloudName,
      apiKey: cfg.apiKey,
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/video/upload`,
      timestamp,
      signature,
      folder: cfg.testimonialsFolder,
      publicId,
      allowedFormats,
      maxFileSizeBytes: cfg.maxVideoBytes,
    };
  }

  async verifyAndFetchVideoResource(params: {
    publicId: string;
    version: string;
    signature: string;
  }): Promise<CloudinaryVideoResource> {
    const cfg = assertConfigured();

    const sigOk = verifyCloudinaryResponseSignature({
      publicId: params.publicId,
      version: params.version,
      signature: params.signature,
      apiSecret: cfg.apiSecret,
    });
    if (!sigOk) {
      throw new BadRequestError(
        'Cloudinary upload signature verification failed',
        'CLOUDINARY_SIGNATURE_INVALID',
      );
    }

    const encodedPublicId = params.publicId
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');

    const basicAuth = Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`).toString('base64');
    const response = await fetchCloudinary(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/resources/video/upload/${encodedPublicId}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${basicAuth}`,
        },
      },
    );

    const payload = (await response.json().catch(() => null)) as {
      public_id?: string;
      version?: number | string;
      resource_type?: string;
      format?: string;
      bytes?: number;
      duration?: number;
      width?: number;
      height?: number;
      secure_url?: string;
      error?: { message?: string };
    } | null;

    if (!response.ok || !payload?.public_id || !payload.secure_url) {
      throw new BadRequestError(
        payload?.error?.message ?? 'Uploaded video could not be verified on Cloudinary',
        'CLOUDINARY_ASSET_NOT_FOUND',
      );
    }

    if (payload.resource_type !== 'video') {
      throw new BadRequestError('Uploaded asset must be a video resource', 'INVALID_VIDEO_RESOURCE');
    }

    const normalizedFormat = (payload.format ?? '').toLowerCase();
    if (!(ALLOWED_TESTIMONIAL_VIDEO_FORMATS as readonly string[]).includes(normalizedFormat)) {
      throw new BadRequestError(
        `Unsupported video format "${payload.format ?? 'unknown'}". Allowed: mp4, mov, webm.`,
        'UNSUPPORTED_VIDEO_FORMAT',
      );
    }

    const bytes = Number(payload.bytes ?? 0);
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > cfg.maxVideoBytes) {
      throw new BadRequestError(
        `Uploaded video exceeds the ${Math.round(cfg.maxVideoBytes / (1024 * 1024))} MB limit`,
        'VIDEO_SIZE_EXCEEDED',
      );
    }

    const resolvedVersion = payload.version !== undefined ? String(payload.version) : params.version;

    return {
      publicId: payload.public_id,
      version: resolvedVersion,
      resourceType: payload.resource_type,
      format: normalizedFormat,
      bytes,
      duration:
        typeof payload.duration === 'number' && Number.isFinite(payload.duration)
          ? Number(payload.duration.toFixed(2))
          : null,
      width: typeof payload.width === 'number' ? payload.width : null,
      height: typeof payload.height === 'number' ? payload.height : null,
      secureUrl: payload.secure_url,
      thumbnailUrl: buildPosterThumbnailUrl(cfg.cloudName, payload.public_id, resolvedVersion),
    };
  }

  async destroyVideoAsset(publicId: string): Promise<'ok' | 'not found'> {
    const cfg = assertConfigured();
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = buildCloudinarySignature(
      {
        invalidate: 'true',
        public_id: publicId,
        timestamp,
      },
      cfg.apiSecret,
    );

    const form = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      api_key: cfg.apiKey,
      signature,
      invalidate: 'true',
    });

    const response = await fetchCloudinary(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/video/destroy`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
    );

    const payload = (await response.json().catch(() => null)) as {
      result?: string;
      error?: { message?: string };
    } | null;

    if (!response.ok) {
      throw new AppError(
        502,
        'CLOUDINARY_DELETE_FAILED',
        payload?.error?.message ?? 'Failed to delete video asset from Cloudinary',
      );
    }

    return payload?.result === 'not found' ? 'not found' : 'ok';
  }
}

export const cloudinaryClient = new CloudinaryClient();
