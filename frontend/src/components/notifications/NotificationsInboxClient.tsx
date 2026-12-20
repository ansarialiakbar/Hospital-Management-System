'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '@hms/shared';
import { PortalShell } from '@/components/PortalShell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate } from '@/lib/format';
import { cn } from '@/lib/utils';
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
        <Button type="button" variant="outline" size="sm" onClick={() => void handleMarkAllRead()}>
          <CheckCheck className="h-4 w-4" />
          <span>Mark all as read</span>
        </Button>
      }
    >
      <div className="mb-4 inline-flex items-center gap-1 rounded-xl border border-border bg-muted/70 p-1">
        <button
          type="button"
          aria-pressed={!unreadOnly}
          onClick={() => setUnreadOnly(false)}
          className={cn(
            'min-h-[36px] rounded-lg px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            !unreadOnly ? 'bg-card text-navy shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          All
        </button>
        <button
          type="button"
          aria-pressed={unreadOnly}
          onClick={() => setUnreadOnly(true)}
          className={cn(
            'min-h-[36px] rounded-lg px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            unreadOnly ? 'bg-card text-navy shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          Unread
        </button>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description={emptySubtitle}
        />
      ) : (
        <div className="space-y-3">
          {items.map((notif) => (
            <Card
              key={notif.id}
              className={cn(!notif.readAt && 'border-teal-200 bg-accent/30')}
            >
              <CardContent className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-navy">
                      {notif.subject ?? notif.eventType}
                    </h3>
                    {!notif.readAt && (
                      <Badge variant="default" className="px-2 py-0 text-[10px] uppercase">
                        New
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-sm text-foreground">{notif.body}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>{formatAppointmentDate(notif.createdAt)}</span>
                    {notif.appointmentId && role === 'PATIENT' && (
                      <Link
                        href={`/patient/bookings/${notif.appointmentId}`}
                        className="font-medium text-primary hover:underline"
                      >
                        View Booking Details
                      </Link>
                    )}
                  </div>
                </div>

                {!notif.readAt && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => void handleMarkRead(notif.id)}
                  >
                    Mark read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
