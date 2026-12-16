import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  calendarMonthQuerySchema,
  doctorSlotsDateQuerySchema,
  type CreateAvailabilityRuleInput,
  type GenerateSlotsInput,
  type UpdateAvailabilityRuleInput,
  type UpdateSlotStatusInput,
} from '@hms/shared';
import { BadRequestError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { availabilityService } from './availability.service';

const uuidSchema = z.string().uuid('Invalid identifier format');

export class AvailabilityController {
  async listRules(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const rules = await availabilityService.listRules(req.authUser.id);
    sendSuccess(res, rules);
  }

  async createRule(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const result = await availabilityService.createRule(
      req.authUser.id,
      req.body as CreateAvailabilityRuleInput,
    );
    sendSuccess(res, result, 201);
  }

  async updateRule(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.ruleId);
    if (!parsedId.success) throw new BadRequestError('Invalid schedule ID', 'INVALID_ID');

    const result = await availabilityService.updateRule(
      req.authUser.id,
      parsedId.data,
      req.body as UpdateAvailabilityRuleInput,
    );
    sendSuccess(res, result);
  }

  async deleteRule(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.ruleId);
    if (!parsedId.success) throw new BadRequestError('Invalid schedule ID', 'INVALID_ID');

    const result = await availabilityService.deleteRule(req.authUser.id, parsedId.data);
    sendSuccess(res, result);
  }

  async generateSlots(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const result = await availabilityService.generateSlots(
      req.authUser.id,
      req.body as GenerateSlotsInput,
    );
    sendSuccess(res, result);
  }

  async getCalendarMonth(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = calendarMonthQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Month query parameter (YYYY-MM) is required',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }
    const calendar = await availabilityService.getCalendarMonth(req.authUser.id, parsed.data.month);
    sendSuccess(res, calendar);
  }

  async getDaySlots(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsed = doctorSlotsDateQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestError(
        'Date query parameter (YYYY-MM-DD) is required',
        'VALIDATION_ERROR',
        parsed.error.flatten().fieldErrors,
      );
    }
    const slots = await availabilityService.getDaySlots(req.authUser.id, parsed.data.date);
    sendSuccess(res, slots);
  }

  async updateSlotStatus(req: Request, res: Response): Promise<void> {
    if (!req.authUser) throw new UnauthorizedError();
    const parsedId = uuidSchema.safeParse(req.params.slotId);
    if (!parsedId.success) throw new BadRequestError('Invalid slot ID', 'INVALID_ID');

    const slot = await availabilityService.updateSlotStatus(
      req.authUser.id,
      parsedId.data,
      req.body as UpdateSlotStatusInput,
    );
    sendSuccess(res, slot);
  }
}

export const availabilityController = new AvailabilityController();
