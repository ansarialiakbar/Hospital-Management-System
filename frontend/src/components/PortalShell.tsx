'use client';

import React from 'react';
import { DashboardLayout, type DashboardLayoutProps } from '@/components/layout/DashboardLayout';

export function PortalShell(props: DashboardLayoutProps) {
  return <DashboardLayout {...props} />;
}
