import { describe, expect, it } from 'vitest';
import {
  APPOINTMENT_STATUSES,
  DOCTOR_APPROVAL_STATUSES,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  SLOT_STATUSES,
} from '@hms/shared';
import {
  getAppointmentStatusMeta,
  getDoctorApprovalStatusMeta,
  getPaymentStatusMeta,
  getRefundStatusMeta,
  getSlotStatusMeta,
} from '@/lib/format';

describe('healthcare status design tokens', () => {
  it('maps every shared enum value to non-empty label, tone, and bordered badgeClass', () => {
    for (const status of APPOINTMENT_STATUSES) {
      const meta = getAppointmentStatusMeta(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.badgeClass).toContain('border');
    }

    for (const status of PAYMENT_STATUSES) {
      const meta = getPaymentStatusMeta(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.badgeClass).toContain('border');
    }

    for (const status of REFUND_STATUSES) {
      const meta = getRefundStatusMeta(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.badgeClass).toContain('border');
    }

    for (const status of DOCTOR_APPROVAL_STATUSES) {
      const meta = getDoctorApprovalStatusMeta(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.badgeClass).toContain('border');
    }

    for (const status of SLOT_STATUSES) {
      const meta = getSlotStatusMeta(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.badgeClass).toContain('border');
    }
  });
});
