import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsInboxClient } from '../src/components/notifications/NotificationsInboxClient';

const { listMock, markAsReadMock, markAllAsReadMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  markAsReadMock: vi.fn(),
  markAllAsReadMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/doctor/notifications',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'doc-u1', role: 'DOCTOR', email: 'doc@hms.test' } },
    clearSession: vi.fn(),
  }),
}));

vi.mock('@/services/notification.service', () => ({
  notificationService: {
    list: listMock,
    markAsRead: markAsReadMock,
    markAllAsRead: markAllAsReadMock,
  },
}));

describe('Notifications Inbox Client UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders booking alerts and daily summaries and supports marking notifications read', async () => {
    listMock.mockResolvedValue({
      items: [
        {
          id: 'n1',
          appointmentId: null,
          channel: 'IN_APP',
          eventType: 'DOCTOR_DAILY_SUMMARY',
          subject: 'Daily Appointment Summary (2026-12-20) · 2 Scheduled',
          body: 'You have 2 confirmed appointments today.',
          status: 'SENT',
          readAt: null,
          createdAt: '2026-12-20T03:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 30, total: 1, totalPages: 1 },
    });

    markAsReadMock.mockResolvedValue({
      id: 'n1',
      appointmentId: null,
      channel: 'IN_APP',
      eventType: 'DOCTOR_DAILY_SUMMARY',
      subject: 'Daily Appointment Summary (2026-12-20) · 2 Scheduled',
      body: 'You have 2 confirmed appointments today.',
      status: 'READ',
      readAt: '2026-12-20T04:00:00.000Z',
      createdAt: '2026-12-20T03:00:00.000Z',
    });

    render(
      <NotificationsInboxClient
        role="DOCTOR"
        title="Notifications & Daily Summaries"
        subtitle="Track new patient bookings and summaries."
        emptySubtitle="No alerts yet."
      />,
    );

    expect(
      await screen.findByText('Daily Appointment Summary (2026-12-20) · 2 Scheduled'),
    ).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mark read' }));

    await waitFor(() => {
      expect(markAsReadMock).toHaveBeenCalledWith('n1');
      expect(screen.queryByText('New')).not.toBeInTheDocument();
    });
  });
});
