import { CANCELLATION_POLICY } from '@hms/shared';

export interface CancellationPolicyEvaluation {
  hoursBeforeStart: number;
  refundPercentage: number;
  refundAmountPaise: number;
  releaseSlot: boolean;
  tierLabel: 'FULL_REFUND' | 'PARTIAL_REFUND' | 'NO_REFUND' | 'UNPAID';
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
    };
  }

  if (hoursBeforeStart >= CANCELLATION_POLICY.FULL_REFUND_HOURS_BEFORE) {
    return {
      hoursBeforeStart,
      refundPercentage: 100,
      refundAmountPaise: paidAmountPaise,
      releaseSlot: true,
      tierLabel: 'FULL_REFUND',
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
    };
  }

  return {
    hoursBeforeStart,
    refundPercentage: 0,
    refundAmountPaise: 0,
    releaseSlot: false,
    tierLabel: 'NO_REFUND',
  };
}
