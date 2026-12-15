import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────

export interface Notification {
  id: string;
  recipientId: string;
  type: string;
  severity: string;
  title: string;
  message: string;
  incidentId: string | null;
  trackingNumber: string | null;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationFilters {
  isRead?: boolean;
  type?: string;
  severity?: string;
}

// ── API Functions ─────────────────────────────────────────────────────

/**
 * List notifications for the authenticated user.
 */
export async function listNotifications(filters: NotificationFilters = {}): Promise<{ notifications: Notification[]; count: number }> {
  const params = new URLSearchParams();
  if (filters.isRead !== undefined) params.append('isRead', String(filters.isRead));
  if (filters.type) params.append('type', filters.type);
  if (filters.severity) params.append('severity', filters.severity);

  const qs = params.toString();
  const response = await apiClient.get<{ notifications: Notification[]; count: number }>(
    `/notifications${qs ? `?${qs}` : ''}`
  );
  return response;
}

/**
 * Get unread notification count.
 */
export async function getUnreadCount(): Promise<number> {
  const response = await apiClient.get<{ count: number }>('/notifications/unread-count');
  return response.count;
}

/**
 * Mark a notification as read.
 */
export async function markNotificationAsRead(notificationId: string): Promise<void> {
  await apiClient.patch(`/notifications/${notificationId}/read`);
}

/**
 * Mark all notifications as read.
 */
export async function markAllNotificationsAsRead(): Promise<number> {
  const response = await apiClient.patch<{ count: number }>('/notifications/read-all');
  return response.count;
}
