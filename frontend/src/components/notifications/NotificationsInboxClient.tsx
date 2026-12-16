'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { NotificationItem } from '@hms/shared';
import { PortalShell } from '@/components/PortalShell';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate } from '@/lib/format';
import { notificationService } from '@/services/notification.service';

interface NotificationsInboxClientProps {
  title: string;
  subtitle: string;
  emptySubtitle: string;
  role: 'PATIENT' | 'DOCTOR';
}

export function NotificationsInboxClient({
  title,
  subtitle,
  emptySubtitle,
  role,
}: NotificationsInboxClientProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await notificationService.list({ unreadOnly, limit: 30 });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load notifications');
    } finally {
      setIsLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    try {
      const updated = await notificationService.markAsRead(id);
      setItems((prev) =>
        prev
          .map((item) => (item.id === id ? updated : item))
          .filter((item) => (!unreadOnly ? true : !item.readAt)),
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update notification');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllAsRead();
      await loadNotifications();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to mark all read');
    }
  };

  return (
    <PortalShell
      title={title}
      subtitle={subtitle}
      actions={
        <button
          type="button"
          onClick={() => void handleMarkAllRead()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Mark all as read
        </button>
      }
    >
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setUnreadOnly(false)}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
            !unreadOnly ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setUnreadOnly(true)}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
            unreadOnly ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Unread
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{emptySubtitle}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((notif) => (
            <div
              key={notif.id}
              className={`flex flex-col justify-between gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center ${
                notif.readAt ? 'border-slate-200 bg-white' : 'border-teal-200 bg-teal-50/40'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {notif.subject ?? notif.eventType}
                  </h3>
                  {!notif.readAt && (
                    <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-semibold uppercase text-white">
                      New
                    </span>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{notif.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>{formatAppointmentDate(notif.createdAt)}</span>
                  {notif.appointmentId && role === 'PATIENT' && (
                    <Link
                      href={`/patient/bookings/${notif.appointmentId}`}
                      className="font-medium text-teal-700 hover:underline"
                    >
                      View Booking Details
                    </Link>
                  )}
                </div>
              </div>

              {!notif.readAt && (
                <button
                  type="button"
                  onClick={() => void handleMarkRead(notif.id)}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
