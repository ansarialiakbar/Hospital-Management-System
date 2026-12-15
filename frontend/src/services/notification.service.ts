import type { NotificationItem, PaginatedResponse } from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

export const notificationService = {
  list(params: { unreadOnly?: boolean; page?: number; limit?: number } = {}) {
    const search = new URLSearchParams({
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 20),
    });
    if (params.unreadOnly) {
      search.set('unreadOnly', 'true');
    }
    return apiFetch<PaginatedResponse<NotificationItem>>(`/notifications?${search.toString()}`);
  },
  markAsRead(notificationId: string) {
    return apiFetch<NotificationItem>(`/notifications/${notificationId}/read`, {
      method: 'PATCH',
    });
  },
  markAllAsRead() {
    return apiFetch<{ updatedCount: number }>('/notifications/read-all', {
      method: 'PATCH',
    });
  },
};
