import type { Knex } from 'knex';
import type {
  AdminTestimonialsQueryInput,
  PaginatedResponse,
  PublicTestimonialItem,
  TestimonialItem,
  TestimonialStatus,
  TestimonialType,
  VerifiedTestimonialVideoAsset,
} from '@hms/shared';
import { db } from '../../config/db';

export interface TestimonialRecord {
  id: string;
  type: TestimonialType;
  patient_display_name: string;
  title: string;
  content: string | null;
  doctor_name: string | null;
  patient_avatar_url: string | null;
  video_provider: string | null;
  video_public_id: string | null;
  video_secure_url: string | null;
  video_thumbnail_url: string | null;
  video_duration: string | number | null;
  video_format: string | null;
  video_size_bytes: string | number | null;
  video_width: number | null;
  video_height: number | null;
  status: TestimonialStatus;
  is_featured: boolean;
  display_order: number;
  consent_confirmed: boolean;
  published_at: Date | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface UploadIntentRecord {
  id: string;
  public_id: string;
  folder: string;
  original_filename: string;
  expected_format: string;
  expected_size_bytes: string | number;
  status: 'SIGNED' | 'VERIFIED' | 'ATTACHED' | 'CLEANED';
  verified_metadata: VerifiedTestimonialVideoAsset | string | null;
  testimonial_id: string | null;
  requested_by: string | null;
  expires_at: Date;
  created_at: Date;
  updated_at: Date;
}

function toLikePattern(q: string): string {
  return `%${q.trim().replace(/[%_]/g, '\\$&')}%`;
}

export function mapTestimonialToDto(row: TestimonialRecord): TestimonialItem {
  return {
    id: row.id,
    type: row.type,
    patientDisplayName: row.patient_display_name,
    title: row.title,
    content: row.content,
    doctorName: row.doctor_name,
    patientAvatarUrl: row.patient_avatar_url,
    videoProvider: row.video_provider,
    videoPublicId: row.video_public_id,
    videoSecureUrl: row.video_secure_url,
    videoThumbnailUrl: row.video_thumbnail_url,
    videoDuration: row.video_duration !== null ? Number(row.video_duration) : null,
    videoFormat: row.video_format,
    videoSizeBytes: row.video_size_bytes !== null ? Number(row.video_size_bytes) : null,
    videoWidth: row.video_width,
    videoHeight: row.video_height,
    status: row.status,
    isFeatured: row.is_featured,
    displayOrder: row.display_order,
    consentConfirmed: row.consent_confirmed,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function mapTestimonialToPublicDto(row: TestimonialRecord): PublicTestimonialItem {
  return {
    id: row.id,
    type: row.type,
    patientDisplayName: row.patient_display_name,
    title: row.title,
    content: row.content,
    doctorName: row.doctor_name,
    patientAvatarUrl: row.patient_avatar_url,
    videoSecureUrl: row.video_secure_url,
    videoThumbnailUrl: row.video_thumbnail_url,
    videoDuration: row.video_duration !== null ? Number(row.video_duration) : null,
    videoFormat: row.video_format,
    videoWidth: row.video_width,
    videoHeight: row.video_height,
    isFeatured: row.is_featured,
    displayOrder: row.display_order,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
  };
}

export class TestimonialsRepository {
  async listAdmin(
    query: AdminTestimonialsQueryInput,
  ): Promise<PaginatedResponse<TestimonialItem>> {
    const base = db('testimonials');

    if (query.type) {
      base.where('type', query.type);
    }
    if (query.status) {
      base.where('status', query.status);
    }
    if (query.q && query.q.trim()) {
      const pattern = toLikePattern(query.q);
      base.where(function searchTestimonials() {
        this.whereILike('patient_display_name', pattern)
          .orWhereILike('title', pattern)
          .orWhereILike('doctor_name', pattern);
      });
    }

    const countRow = await base.clone().count<{ total: string }>('id as total').first();
    const total = Number(countRow?.total ?? 0);
    const offset = (query.page - 1) * query.limit;

    const rows = await base
      .clone()
      .select<TestimonialRecord[]>('*')
      .orderBy('display_order', 'asc')
      .orderBy('created_at', 'desc')
      .limit(query.limit)
      .offset(offset);

    return {
      items: rows.map(mapTestimonialToDto),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findById(id: string, trx?: Knex.Transaction): Promise<TestimonialRecord | undefined> {
    const query = trx ?? db;
    return query('testimonials').where({ id }).first<TestimonialRecord>();
  }

  async listPublic(options: { featuredOnly?: boolean; limit?: number } = {}): Promise<PublicTestimonialItem[]> {
    const query = db('testimonials')
      .where({
        status: 'PUBLISHED',
        consent_confirmed: true,
      })
      .select<TestimonialRecord[]>('*')
      .orderBy('is_featured', 'desc')
      .orderBy('display_order', 'asc')
      .orderBy('published_at', 'desc')
      .limit(Math.min(Math.max(options.limit ?? 24, 1), 50));

    if (options.featuredOnly) {
      query.where('is_featured', true);
    }

    const rows = await query;
    return rows.map(mapTestimonialToPublicDto);
  }

  async createUploadIntent(input: {
    publicId: string;
    folder: string;
    originalFilename: string;
    expectedFormat: string;
    expectedSizeBytes: number;
    requestedBy: string;
    expiresAt: Date;
  }): Promise<UploadIntentRecord> {
    const [row] = await db('testimonial_upload_intents')
      .insert({
        public_id: input.publicId,
        folder: input.folder,
        original_filename: input.originalFilename,
        expected_format: input.expectedFormat,
        expected_size_bytes: input.expectedSizeBytes,
        status: 'SIGNED',
        requested_by: input.requestedBy,
        expires_at: input.expiresAt,
      })
      .returning<UploadIntentRecord[]>('*');
    if (!row) {
      throw new Error('Failed to create testimonial upload intent');
    }
    return row;
  }

  async findUploadIntentById(
    id: string,
    trx?: Knex.Transaction,
  ): Promise<UploadIntentRecord | undefined> {
    const query = trx ?? db;
    return query('testimonial_upload_intents').where({ id }).first<UploadIntentRecord>();
  }

  async listExpiredUnattachedIntents(olderThan: Date, limit = 25): Promise<UploadIntentRecord[]> {
    return db('testimonial_upload_intents')
      .whereIn('status', ['SIGNED', 'VERIFIED'])
      .whereNull('testimonial_id')
      .where('expires_at', '<', olderThan)
      .orderBy('expires_at', 'asc')
      .limit(limit)
      .select<UploadIntentRecord[]>('*');
  }
}

export const testimonialsRepository = new TestimonialsRepository();
