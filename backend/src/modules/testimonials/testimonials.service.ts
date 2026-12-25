import crypto from 'node:crypto';
import type { Knex } from 'knex';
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
import { db } from '../../config/db';
import { getCloudinaryConfig } from '../../config/env';
import { logger } from '../../config/logger';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { cloudinaryClient } from './cloudinary.client';
import {
  mapTestimonialToDto,
  testimonialsRepository,
  type TestimonialRecord,
  type UploadIntentRecord,
} from './testimonials.repository';

const MIME_TO_FORMAT: Record<string, 'mp4' | 'mov' | 'webm'> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

async function recordTestimonialAudit(
  trx: Knex.Transaction,
  params: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    ipAddress?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await trx('audit_logs').insert({
    actor_user_id: params.actorUserId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    ip_address: params.ipAddress ?? null,
    metadata: JSON.stringify(params.metadata ?? {}),
  });
}

function parseVerifiedMetadata(intent: UploadIntentRecord): VerifiedTestimonialVideoAsset | null {
  if (!intent.verified_metadata) return null;
  if (typeof intent.verified_metadata === 'string') {
    return JSON.parse(intent.verified_metadata) as VerifiedTestimonialVideoAsset;
  }
  return intent.verified_metadata;
}

export class TestimonialsService {
  async listAdmin(
    query: AdminTestimonialsQueryInput,
  ): Promise<PaginatedResponse<TestimonialItem>> {
    return testimonialsRepository.listAdmin(query);
  }

  async listPublic(options: { featuredOnly?: boolean; limit?: number } = {}): Promise<PublicTestimonialItem[]> {
    return testimonialsRepository.listPublic(options);
  }

  async requestUploadSignature(
    adminUserId: string,
    input: TestimonialUploadSignatureInput,
  ): Promise<TestimonialUploadSignatureResponse> {
    const cfg = getCloudinaryConfig();
    if (input.fileSizeBytes > cfg.maxVideoBytes) {
      throw new BadRequestError(
        `Video size exceeds the maximum allowed ${Math.round(cfg.maxVideoBytes / (1024 * 1024))} MB`,
        'VIDEO_SIZE_EXCEEDED',
      );
    }

    const expectedFormat = MIME_TO_FORMAT[input.contentType];
    if (!expectedFormat) {
      throw new BadRequestError('Unsupported video format', 'UNSUPPORTED_VIDEO_FORMAT');
    }

    const uniqueSuffix = crypto.randomUUID().replace(/-/g, '');
    const publicId = `${cfg.testimonialsFolder}/vid_${uniqueSuffix}`;
    const signed = cloudinaryClient.createSignedVideoUpload(publicId);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    const intent = await testimonialsRepository.createUploadIntent({
      publicId,
      folder: cfg.testimonialsFolder,
      originalFilename: input.fileName,
      expectedFormat,
      expectedSizeBytes: input.fileSizeBytes,
      requestedBy: adminUserId,
      expiresAt,
    });

    return {
      intentId: intent.id,
      cloudName: signed.cloudName,
      apiKey: signed.apiKey,
      uploadUrl: signed.uploadUrl,
      timestamp: signed.timestamp,
      signature: signed.signature,
      folder: signed.folder,
      publicId: signed.publicId,
      allowedFormats: signed.allowedFormats,
      maxFileSizeBytes: signed.maxFileSizeBytes,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async verifyUploadedVideo(
    input: VerifyTestimonialUploadInput,
  ): Promise<VerifiedTestimonialVideoAsset> {
    const intent = await testimonialsRepository.findUploadIntentById(input.intentId);
    if (!intent) {
      throw new NotFoundError('Upload authorization intent not found');
    }
    if (intent.status === 'CLEANED') {
      throw new BadRequestError('Upload authorization has expired or been cleaned up');
    }
    if (intent.status === 'ATTACHED') {
      throw new ConflictError('This upload has already been attached to a testimonial');
    }
    if (new Date(intent.expires_at).getTime() < Date.now()) {
      throw new BadRequestError('Upload authorization has expired; please upload again');
    }
    if (intent.public_id !== input.publicId) {
      throw new BadRequestError(
        'Uploaded video public ID does not match authorized upload intent',
        'PUBLIC_ID_MISMATCH',
      );
    }

    const cfg = getCloudinaryConfig();
    if (!input.publicId.startsWith(`${cfg.testimonialsFolder}/`)) {
      throw new BadRequestError(
        'Uploaded asset is outside the allowed testimonials folder',
        'INVALID_ASSET_FOLDER',
      );
    }

    const resource = await cloudinaryClient.verifyAndFetchVideoResource({
      publicId: input.publicId,
      version: input.version,
      signature: input.signature,
    });

    const verifiedAsset: VerifiedTestimonialVideoAsset = {
      intentId: intent.id,
      videoProvider: 'cloudinary',
      videoPublicId: resource.publicId,
      videoSecureUrl: resource.secureUrl,
      videoThumbnailUrl: resource.thumbnailUrl,
      videoDuration: resource.duration,
      videoFormat: resource.format,
      videoSizeBytes: resource.bytes,
      videoWidth: resource.width,
      videoHeight: resource.height,
    };

    await db('testimonial_upload_intents')
      .where({ id: intent.id })
      .update({
        status: 'VERIFIED',
        verified_metadata: JSON.stringify(verifiedAsset),
      });

    return verifiedAsset;
  }

  async createTestimonial(
    adminUserId: string,
    input: CreateTestimonialInput,
    ipAddress: string | null,
  ): Promise<TestimonialItem> {
    if (input.status === 'PUBLISHED' && !input.consentConfirmed) {
      throw new BadRequestError(
        'Explicit patient consent must be confirmed before publishing',
        'CONSENT_REQUIRED',
      );
    }

    const created = await db.transaction(async (trx) => {
      let videoAsset: VerifiedTestimonialVideoAsset | null = null;
      if (input.type === 'VIDEO') {
        if (!input.uploadIntentId) {
          throw new BadRequestError('Video testimonial requires a verified video upload');
        }
        const intent = await trx('testimonial_upload_intents')
          .where({ id: input.uploadIntentId })
          .forUpdate()
          .first<UploadIntentRecord>();

        if (!intent || intent.status !== 'VERIFIED') {
          throw new BadRequestError(
            'Video upload must be verified before saving testimonial',
            'VIDEO_NOT_VERIFIED',
          );
        }
        if (intent.testimonial_id) {
          throw new ConflictError('This uploaded video is already linked to another testimonial');
        }
        videoAsset = parseVerifiedMetadata(intent);
        if (!videoAsset) {
          throw new BadRequestError('Verified video metadata is missing');
        }
      }

      const [inserted] = await trx('testimonials')
        .insert({
          type: input.type,
          patient_display_name: input.patientDisplayName,
          title: input.title,
          content: input.content ?? null,
          doctor_name: input.doctorName ?? null,
          patient_avatar_url: input.patientAvatarUrl ?? null,
          video_provider: videoAsset ? videoAsset.videoProvider : null,
          video_public_id: videoAsset ? videoAsset.videoPublicId : null,
          video_secure_url: videoAsset ? videoAsset.videoSecureUrl : null,
          video_thumbnail_url: videoAsset
            ? (input.videoThumbnailUrl ?? videoAsset.videoThumbnailUrl)
            : null,
          video_duration: videoAsset ? videoAsset.videoDuration : null,
          video_format: videoAsset ? videoAsset.videoFormat : null,
          video_size_bytes: videoAsset ? videoAsset.videoSizeBytes : null,
          video_width: videoAsset ? videoAsset.videoWidth : null,
          video_height: videoAsset ? videoAsset.videoHeight : null,
          status: input.status,
          is_featured: input.isFeatured,
          display_order: input.displayOrder,
          consent_confirmed: input.consentConfirmed,
          published_at: input.status === 'PUBLISHED' ? trx.fn.now() : null,
          created_by: adminUserId,
          updated_by: adminUserId,
        })
        .returning<TestimonialRecord[]>('*');

      if (!inserted) {
        throw new Error('Failed to create testimonial record');
      }

      if (videoAsset) {
        await trx('testimonial_upload_intents')
          .where({ id: videoAsset.intentId })
          .update({
            status: 'ATTACHED',
            testimonial_id: inserted.id,
          });
      }

      await recordTestimonialAudit(trx, {
        actorUserId: adminUserId,
        action: 'TESTIMONIAL_CREATED',
        entityType: 'testimonial',
        entityId: inserted.id,
        ipAddress,
        metadata: {
          type: inserted.type,
          status: inserted.status,
          hasVideo: Boolean(videoAsset),
        },
      });

      return inserted;
    });

    return mapTestimonialToDto(created);
  }

  async updateTestimonial(
    id: string,
    adminUserId: string,
    input: UpdateTestimonialInput,
    ipAddress: string | null,
  ): Promise<TestimonialItem> {
    let oldVideoPublicIdToDestroy: string | null = null;

    const updated = await db.transaction(async (trx) => {
      const existing = await trx('testimonials')
        .where({ id })
        .forUpdate()
        .first<TestimonialRecord>();

      if (!existing) {
        throw new NotFoundError('Testimonial not found');
      }

      const nextStatus = input.status ?? existing.status;
      const nextConsent = input.consentConfirmed ?? existing.consent_confirmed;
      const nextContent = input.content !== undefined ? input.content : existing.content;

      if (existing.type === 'TEXT' && (!nextContent || nextContent.trim().length < 10)) {
        throw new BadRequestError(
          'Text testimonial content must be at least 10 characters',
          'VALIDATION_ERROR',
        );
      }

      if (nextStatus === 'PUBLISHED' && !nextConsent) {
        throw new BadRequestError(
          'Explicit patient consent must be confirmed before publishing',
          'CONSENT_REQUIRED',
        );
      }

      let replacementAsset: VerifiedTestimonialVideoAsset | null = null;
      if (input.uploadIntentId) {
        if (existing.type !== 'VIDEO') {
          throw new BadRequestError('Cannot attach a video upload to a TEXT testimonial');
        }
        const intent = await trx('testimonial_upload_intents')
          .where({ id: input.uploadIntentId })
          .forUpdate()
          .first<UploadIntentRecord>();

        if (!intent || intent.status !== 'VERIFIED') {
          throw new BadRequestError(
            'Replacement video upload must be verified before updating',
            'VIDEO_NOT_VERIFIED',
          );
        }
        if (intent.testimonial_id && intent.testimonial_id !== id) {
          throw new ConflictError('This uploaded video is already linked to another testimonial');
        }
        replacementAsset = parseVerifiedMetadata(intent);
        if (!replacementAsset) {
          throw new BadRequestError('Verified video metadata is missing');
        }

        if (existing.video_public_id && existing.video_public_id !== replacementAsset.videoPublicId) {
          oldVideoPublicIdToDestroy = existing.video_public_id;
        }
      }

      const patch: Record<string, unknown> = {
        updated_by: adminUserId,
      };
      if (input.patientDisplayName !== undefined) patch.patient_display_name = input.patientDisplayName;
      if (input.title !== undefined) patch.title = input.title;
      if (input.content !== undefined) patch.content = input.content;
      if (input.doctorName !== undefined) patch.doctor_name = input.doctorName;
      if (input.patientAvatarUrl !== undefined) patch.patient_avatar_url = input.patientAvatarUrl;
      if (input.isFeatured !== undefined) patch.is_featured = input.isFeatured;
      if (input.displayOrder !== undefined) patch.display_order = input.displayOrder;
      if (input.consentConfirmed !== undefined) patch.consent_confirmed = input.consentConfirmed;
      if (input.videoThumbnailUrl !== undefined) {
        patch.video_thumbnail_url = input.videoThumbnailUrl;
      }

      if (input.status !== undefined) {
        patch.status = input.status;
        if (input.status === 'PUBLISHED' && !existing.published_at) {
          patch.published_at = trx.fn.now();
        }
      }

      if (replacementAsset) {
        patch.video_provider = replacementAsset.videoProvider;
        patch.video_public_id = replacementAsset.videoPublicId;
        patch.video_secure_url = replacementAsset.videoSecureUrl;
        patch.video_thumbnail_url =
          input.videoThumbnailUrl ?? replacementAsset.videoThumbnailUrl;
        patch.video_duration = replacementAsset.videoDuration;
        patch.video_format = replacementAsset.videoFormat;
        patch.video_size_bytes = replacementAsset.videoSizeBytes;
        patch.video_width = replacementAsset.videoWidth;
        patch.video_height = replacementAsset.videoHeight;

        await trx('testimonial_upload_intents')
          .where({ id: replacementAsset.intentId })
          .update({
            status: 'ATTACHED',
            testimonial_id: id,
          });
      }

      const [saved] = await trx('testimonials')
        .where({ id })
        .update(patch)
        .returning<TestimonialRecord[]>('*');

      if (!saved) {
        throw new NotFoundError('Testimonial not found');
      }

      await recordTestimonialAudit(trx, {
        actorUserId: adminUserId,
        action: 'TESTIMONIAL_UPDATED',
        entityType: 'testimonial',
        entityId: id,
        ipAddress,
        metadata: {
          status: saved.status,
          replacedVideo: Boolean(replacementAsset),
        },
      });

      return saved;
    });

    // Only delete the previous Cloudinary asset AFTER the DB transaction succeeds
    if (oldVideoPublicIdToDestroy) {
      try {
        await cloudinaryClient.destroyVideoAsset(oldVideoPublicIdToDestroy);
      } catch (err) {
        logger.error(
          { err, oldVideoPublicIdToDestroy, testimonialId: id },
          'Failed to clean up replaced Cloudinary video asset after DB commit',
        );
      }
    }

    return mapTestimonialToDto(updated);
  }

  async deleteTestimonial(
    id: string,
    adminUserId: string,
    ipAddress: string | null,
  ): Promise<{ deleted: true }> {
    const publicIdToDestroy = await db.transaction(async (trx) => {
      const existing = await trx('testimonials')
        .where({ id })
        .forUpdate()
        .first<TestimonialRecord>();

      if (!existing) {
        throw new NotFoundError('Testimonial not found');
      }

      await trx('testimonials').where({ id }).del();

      await recordTestimonialAudit(trx, {
        actorUserId: adminUserId,
        action: 'TESTIMONIAL_DELETED',
        entityType: 'testimonial',
        entityId: id,
        ipAddress,
        metadata: {
          type: existing.type,
          videoPublicId: existing.video_public_id,
        },
      });

      return existing.video_public_id;
    });

    if (publicIdToDestroy) {
      try {
        await cloudinaryClient.destroyVideoAsset(publicIdToDestroy);
      } catch (err) {
        logger.error(
          { err, publicIdToDestroy, testimonialId: id },
          'Failed to delete Cloudinary asset after testimonial deletion',
        );
      }
    }

    return { deleted: true };
  }

  async cleanupOrphanedUploads(
    adminUserId: string,
    ipAddress: string | null,
  ): Promise<OrphanCleanupResult> {
    const expired = await testimonialsRepository.listExpiredUnattachedIntents(new Date(), 50);
    let cleanedCount = 0;
    let failedCount = 0;

    for (const intent of expired) {
      try {
        await cloudinaryClient.destroyVideoAsset(intent.public_id);
        await db('testimonial_upload_intents')
          .where({ id: intent.id })
          .whereNull('testimonial_id')
          .update({ status: 'CLEANED' });
        cleanedCount += 1;
      } catch (err) {
        failedCount += 1;
        logger.warn({ err, intentId: intent.id, publicId: intent.public_id }, 'Orphan cleanup failed');
      }
    }

    if (cleanedCount > 0) {
      await db.transaction(async (trx) => {
        await recordTestimonialAudit(trx, {
          actorUserId: adminUserId,
          action: 'TESTIMONIAL_ORPHANS_CLEANED',
          entityType: 'testimonial_upload_intents',
          entityId: null,
          ipAddress,
          metadata: { scannedCount: expired.length, cleanedCount, failedCount },
        });
      });
    }

    return {
      scannedCount: expired.length,
      cleanedCount,
      failedCount,
    };
  }
}

export const testimonialsService = new TestimonialsService();
