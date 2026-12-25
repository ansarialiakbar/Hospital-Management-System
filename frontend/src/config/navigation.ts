import type React from 'react';
import {
  Activity,
  Bell,
  CalendarDays,
  Clock,
  CreditCard,
  Eye,
  LayoutDashboard,
  Search,
  ShieldCheck,
  Stethoscope,
  UserCircle2,
  Video,
} from 'lucide-react';
import type { AuthMeResponse, UserRole } from '@hms/shared';

export interface SidebarNavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefixes?: string[];
  exact?: boolean;
}

export interface SidebarNavSection {
  id: string;
  title: string;
  items: SidebarNavItem[];
}

export const ADMIN_NAV_SECTIONS: SidebarNavSection[] = [
  {
    id: 'admin-core',
    title: 'Administration',
    items: [
      {
        href: '/admin',
        label: 'Admin Console',
        icon: ShieldCheck,
        exact: true,
      },
      {
        href: '/admin/testimonials',
        label: 'Testimonials',
        icon: Video,
      },
    ],
  },
  {
    id: 'admin-directory',
    title: 'Public Directory',
    items: [
      {
        href: '/doctors',
        label: 'Find Doctors',
        icon: Search,
        matchPrefixes: ['/doctors'],
      },
    ],
  },
];

export const DOCTOR_NAV_SECTIONS: SidebarNavSection[] = [
  {
    id: 'doctor-practice',
    title: 'Practice Portal',
    items: [
      { href: '/doctor', label: 'Overview', icon: LayoutDashboard, exact: true },
      { href: '/doctor/queue', label: 'Live Queue', icon: Activity },
      { href: '/doctor/profile', label: 'Edit Profile', icon: Stethoscope },
      { href: '/doctor/availability', label: 'Availability', icon: Clock },
      { href: '/doctor/appointments', label: 'Appointments', icon: CalendarDays },
      { href: '/doctor/notifications', label: 'Notifications', icon: Bell },
      { href: '/doctor/preview', label: 'Profile Preview', icon: Eye },
    ],
  },
  {
    id: 'doctor-directory',
    title: 'Directory',
    items: [
      {
        href: '/doctors',
        label: 'Find Doctors',
        icon: Search,
        matchPrefixes: ['/doctors'],
      },
    ],
  },
];

export const PATIENT_NAV_SECTIONS: SidebarNavSection[] = [
  {
    id: 'patient-care',
    title: 'Patient Portal',
    items: [
      { href: '/patient', label: 'Overview', icon: LayoutDashboard, exact: true },
      {
        href: '/doctors',
        label: 'Find Doctors',
        icon: Search,
        matchPrefixes: ['/doctors'],
      },
      {
        href: '/patient/appointments',
        label: 'Appointments',
        icon: CalendarDays,
        matchPrefixes: ['/patient/bookings'],
      },
      { href: '/patient/queue', label: 'Live Queue', icon: Activity },
      { href: '/patient/payments', label: 'Payments & Receipts', icon: CreditCard },
      { href: '/patient/notifications', label: 'Notifications', icon: Bell },
      { href: '/patient/profile', label: 'Profile', icon: UserCircle2 },
    ],
  },
];

export function getSidebarSectionsForRole(role?: UserRole): SidebarNavSection[] {
  switch (role) {
    case 'ADMIN':
      return ADMIN_NAV_SECTIONS;
    case 'DOCTOR':
      return DOCTOR_NAV_SECTIONS;
    case 'PATIENT':
      return PATIENT_NAV_SECTIONS;
    default:
      return [];
  }
}

export function getRolePortalLabel(role?: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin Portal';
    case 'DOCTOR':
      return 'Doctor Portal';
    case 'PATIENT':
      return 'Patient Portal';
    default:
      return 'Healthcare Portal';
  }
}

export function getSessionDisplayName(session: AuthMeResponse | null): string {
  if (!session) return 'Account';
  if (session.user.role === 'PATIENT' && session.patientProfile?.fullName) {
    return session.patientProfile.fullName;
  }
  if (session.user.role === 'DOCTOR' && session.doctorProfile?.fullName) {
    return session.doctorProfile.fullName;
  }
  return session.user.email;
}

export function getDefaultProfilePathForRole(role?: UserRole): string | null {
  switch (role) {
    case 'PATIENT':
      return '/patient/profile';
    case 'DOCTOR':
      return '/doctor/profile';
    case 'ADMIN':
      return '/admin';
    default:
      return null;
  }
}

export function isNavItemActive(pathname: string | null, item: SidebarNavItem): boolean {
  if (!pathname) return false;
  if (pathname === item.href) return true;
  if (!item.exact && item.href !== '/' && pathname.startsWith(`${item.href}/`)) {
    return true;
  }
  if (item.matchPrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return true;
  }
  return false;
}

export function getActiveNavLabel(pathname: string | null, role?: UserRole): string | null {
  const sections = getSidebarSectionsForRole(role);
  for (const section of sections) {
    for (const item of section.items) {
      if (isNavItemActive(pathname, item)) {
        return item.label;
      }
    }
  }
  return null;
}
