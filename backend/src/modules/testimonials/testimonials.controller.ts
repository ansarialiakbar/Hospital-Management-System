import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  adminTestimonialsQuerySchema,
  type CreateTestimonialInput,
  type TestimonialUploadSignatureInput,
  type UpdateTestimonialInput,
  type VerifyTestimonialUploadInput,
} from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { testimonialsService } from './testimonials.service';

const uuidSchema = z.string().uuid('Invalid testimonial ID');

function parseTestimonialId(raw: unknown): string {
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    throw new BadRequestError('Invalid testimonial ID format', 'INVALID_ID');
  }
  return parsed.data;
}

export class TestimonialsController {
  async listPublic(req: Request, res: Response): Promise<void> {
    const featuredOnly = req.query.featured === 'true';
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
    const limit = limitRaw && Number.isFinite(limitRaw) ? limitRaw : undefined;
    const items = await testimonialsService.listPublic({ featuredOnly, limit });
    sendSuccess(res, items);
  }

  async listFeaturedPublic(req: Request, res: Response): Promise<void> {
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
    const limit = limitRaw && Number.isFinite(limitRaw) ? limitRaw : undefined;
    const items = await testimonialsService.listPublic({ featuredOnly: true, limit });
    sendSuccess(res, items);
  }

  async listAdmin(req: Request, res: Response): Promise<void> {
    const parsed = adminTestimonialsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError('Invalid testimonials filter query', 'VALIDATION_ERROR');
    }
    const result = await testimonialsService.listAdmin(parsed.data);
    sendSuccess(res, result);
  }

  async requestUploadSignature(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const signatureData = await testimonialsService.requestUploadSignature(
      req.authUser.id,
      req.body as TestimonialUploadSignatureInput,
    );
    sendSuccess(res, signatureData, 201);
  }

  async verifyUploadedVideo(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const verified = await testimonialsService.verifyUploadedVideo(
      req.body as VerifyTestimonialUploadInput,
    );
    sendSuccess(res, verified);
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const created = await testimonialsService.createTestimonial(
      req.authUser.id,
      req.body as CreateTestimonialInput,
      req.ip ?? null,
    );
    sendSuccess(res, created, 201);
  }

  async update(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseTestimonialId(req.params.testimonialId);
    const updated = await testimonialsService.updateTestimonial(
      id,
      req.authUser.id,
      req.body as UpdateTestimonialInput,
      req.ip ?? null,
    );
    sendSuccess(res, updated);
  }

  async remove(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const id = parseTestimonialId(req.params.testimonialId);
    const result = await testimonialsService.deleteTestimonial(id, req.authUser.id, req.ip ?? null);
    sendSuccess(res, result);
  }

  async cleanupOrphans(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const result = await testimonialsService.cleanupOrphanedUploads(
      req.authUser.id,
      req.ip ?? null,
    );
    sendSuccess(res, result);
  }
}

export const testimonialsController = new TestimonialsController();
