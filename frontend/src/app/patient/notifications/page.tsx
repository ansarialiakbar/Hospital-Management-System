'use client';

import React from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { NotificationsInboxClient } from '@/components/notifications/NotificationsInboxClient';

export default function PatientNotificationsPage() {
  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <NotificationsInboxClient
        role="PATIENT"
        title="Notifications"
        subtitle="Stay informed on appointment confirmations, payment receipts, reschedules, cancellations, and reminders."
        emptySubtitle="Updates regarding your appointments and payments will appear here."
      />
    </AuthGuard>
  );
}
