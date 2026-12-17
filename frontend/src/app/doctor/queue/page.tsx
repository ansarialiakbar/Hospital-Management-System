'use client';

import React from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { DoctorQueueConsoleClient } from '@/components/queue/DoctorQueueConsoleClient';

export default function DoctorQueuePage() {
  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <PortalShell
        title="Live Consultation Queue"
        subtitle="Manage today's patient tokens, check-ins, consultation timing, and real-time queue progress."
      >
        <DoctorQueueConsoleClient />
      </PortalShell>
    </AuthGuard>
  );
}
