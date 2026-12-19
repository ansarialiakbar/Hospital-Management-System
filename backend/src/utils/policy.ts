import { CANCELLATION_POLICY, type CancellationRefundTier } from '@hms/shared';

export interface CancellationPolicyEvaluation {
  hoursBeforeStart: number;
  refundPercentage: number;
  refundAmountPaise: number;
  releaseSlot: boolean;
  tierLabel: CancellationRefundTier;
  policySummary: string;
}

export interface RescheduleEligibilityEvaluation {
  allowed: boolean;
  code?: 'PAST_APPOINTMENT' | 'RESCHEDULE_CUTOFF_PASSED';
  message?: string;
}

export function evaluatePatientCancellationPolicy(
  scheduledStartUtc: Date,
  now: Date,
  paidAmountPaise: number,
): CancellationPolicyEvaluation {
  const hoursBeforeStart = (scheduledStartUtc.getTime() - now.getTime()) / (1000 * 60 * 60);

  if (paidAmountPaise <= 0) {
    return {
      hoursBeforeStart,
      refundPercentage: 0,
      refundAmountPaise: 0,
      releaseSlot: true,
      tierLabel: 'UNPAID',
      policySummary: 'No payment captured; the appointment hold can be cancelled without a refund.',
    };
  }

  if (hoursBeforeStart >= CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE) {
    return {
      hoursBeforeStart,
      refundPercentage: 100,
      refundAmountPaise: paidAmountPaise,
      releaseSlot: true,
      tierLabel: 'FULL_REFUND',
      policySummary: `Cancelled at least ${CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE} hours in advance: 100% full refund and slot release.`,
    };
  }

  if (hoursBeforeStart >= CANCELLATION_POLICY.PARTIAL_REFUND_HOURS_BEFORE) {
    const refundAmountPaise = Math.floor(
      (paidAmountPaise * CANCELLATION_POLICY.PARTIAL_REFUND_PERCENTAGE) / 100,
    );
    return {
      hoursBeforeStart,
      refundPercentage: CANCELLATION_POLICY.PARTIAL_REFUND_PERCENTAGE,
      refundAmountPaise,
      releaseSlot: true,
      tierLabel: 'PARTIAL_REFUND',
      policySummary: `Cancelled between ${CANCELLATION_POLICY.PARTIAL_REFUND_HOURS_BEFORE} and ${CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE} hours before visit: ${CANCELLATION_POLICY.PARTIAL_REFUND_PERCENTAGE}% partial refund and slot release.`,
    };
  }

  return {
    hoursBeforeStart,
    refundPercentage: 0,
    refundAmountPaise: 0,
    releaseSlot: false,
    tierLabel: 'NO_REFUND',
    policySummary: `Cancelled within ${CANCELLATION_POLICY.PARTIAL_REFUND_HOURS_BEFORE} hours of visit start: no refund applies and the paid slot is retained.`,
  };
}

export function evaluateDoctorCancellationPolicy(
  refundableBalancePaise: number,
  scheduledStartUtc: Date,
  now: Date,
): CancellationPolicyEvaluation {
  const hoursBeforeStart = (scheduledStartUtc.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (refundableBalancePaise <= 0) {
    return {
      hoursBeforeStart,
      refundPercentage: 0,
      refundAmountPaise: 0,
      releaseSlot: true,
      tierLabel: 'UNPAID',
      policySummary: 'Cancelled by doctor; no captured payment balance requires refunding.',
    };
  }

  return {
    hoursBeforeStart,
    refundPercentage: 100,
    refundAmountPaise: refundableBalancePaise,
    releaseSlot: true,
    tierLabel: 'FULL_REFUND',
    policySummary: 'Cancelled by doctor/clinic: 100% full refund applies to the patient.',
  };
}

export function evaluatePatientRescheduleEligibility(
  scheduledStartUtc: Date,
  scheduledEndUtc: Date,
  now: Date,
): RescheduleEligibilityEvaluation {
  if (scheduledEndUtc.getTime() <= now.getTime()) {
    return {
      allowed: false,
      code: 'PAST_APPOINTMENT',
      message: 'Cannot reschedule a past or ended appointment',
    };
  }

  const hoursBeforeStart = (scheduledStartUtc.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (hoursBeforeStart < CANCELLATION_POLICY.RESCHEDULE_CUTOFF_HOURS_BEFORE) {
    return {
      allowed: false,
      code: 'RESCHEDULE_CUTOFF_PASSED',
      message: `Patients can only reschedule at least ${CANCELLATION_POLICY.RESCHEDULE_CUTOFF_HOURS_BEFORE} hours before the scheduled start time`,
    };
  }

  return { allowed: true };
}
