'use client';

import React from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { NotificationsInboxClient } from '@/components/notifications/NotificationsInboxClient';

export default function DoctorNotificationsPage() {
  return (
    <AuthGuard allowedRoles={['DOCTOR']}>
      <NotificationsInboxClient
        role="DOCTOR"
        title="Notifications & Daily Summaries"
        subtitle="Track new patient bookings, cancellations, reschedules, and daily appointment summaries."
        emptySubtitle="Alerts for new bookings, schedule changes, and daily summaries will appear here."
      />
    </AuthGuard>
  );
}
