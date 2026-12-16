import { Router } from 'express';
import {
  createAvailabilityRuleSchema,
  generateSlotsSchema,
  updateAvailabilityRuleSchema,
  updateSlotStatusSchema,
} from '@hms/shared';
import { authenticate, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/response';
import { availabilityController } from './availability.controller';

export const availabilityRouter = Router();

availabilityRouter.use(authenticate, requireRole('DOCTOR'));

availabilityRouter.get(
  '/',
  asyncHandler((req, res) => availabilityController.listRules(req, res)),
);

availabilityRouter.post(
  '/',
  validateBody(createAvailabilityRuleSchema),
  asyncHandler((req, res) => availabilityController.createRule(req, res)),
);

availabilityRouter.patch(
  '/:ruleId',
  validateBody(updateAvailabilityRuleSchema),
  asyncHandler((req, res) => availabilityController.updateRule(req, res)),
);

availabilityRouter.delete(
  '/:ruleId',
  asyncHandler((req, res) => availabilityController.deleteRule(req, res)),
);

availabilityRouter.post(
  '/generate-slots',
  validateBody(generateSlotsSchema),
  asyncHandler((req, res) => availabilityController.generateSlots(req, res)),
);

availabilityRouter.get(
  '/calendar',
  asyncHandler((req, res) => availabilityController.getCalendarMonth(req, res)),
);

availabilityRouter.get(
  '/slots',
  asyncHandler((req, res) => availabilityController.getDaySlots(req, res)),
);

availabilityRouter.patch(
  '/slots/:slotId',
  validateBody(updateSlotStatusSchema),
  asyncHandler((req, res) => availabilityController.updateSlotStatus(req, res)),
);
