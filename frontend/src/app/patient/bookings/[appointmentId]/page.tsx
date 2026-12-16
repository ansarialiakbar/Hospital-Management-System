'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { PatientBookingReviewClient } from '@/components/booking/PatientBookingReviewClient';

export default function PatientBookingReviewPage() {
  const params = useParams<{ appointmentId: string }>();
  const appointmentId = typeof params?.appointmentId === 'string' ? params.appointmentId : '';

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="Review Appointment Booking"
        subtitle="Verify your reserved slot, doctor details, and consultation fee before payment."
      >
        <PatientBookingReviewClient appointmentId={appointmentId} />
      </PortalShell>
    </AuthGuard>
  );
}
