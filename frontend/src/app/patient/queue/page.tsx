'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { PatientLiveQueueClient } from '@/components/queue/PatientLiveQueueClient';

function PatientQueueContent() {
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get('appointmentId') ?? undefined;

  return <PatientLiveQueueClient appointmentId={appointmentId} />;
}

export default function PatientQueuePage() {
  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="Live Queue & Waiting Time"
        subtitle="Track your appointment token, patients ahead, and estimated wait time in real time."
      >
        <Suspense
          fallback={<div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
        >
          <PatientQueueContent />
        </Suspense>
      </PortalShell>
    </AuthGuard>
  );
}
