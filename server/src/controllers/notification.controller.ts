import type { Request, Response, NextFunction } from 'express';
import { NotificationService } from '../services/notification.service.js';

export class NotificationController {
  /**
   * GET /notifications — List notifications for the authenticated user.
   */
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const { isRead, type, severity } = req.query as Record<string, string | undefined>;

      const filters: { isRead?: boolean; type?: string; severity?: string } = {};
      if (isRead !== undefined) filters.isRead = isRead === 'true';
      if (type) filters.type = type;
      if (severity) filters.severity = severity;

      const notifications = await NotificationService.listForUser(userId, filters);

      res.status(200).json({
        status: 'success',
        data: {
          notifications: notifications.map((n: { id: string; recipientId: string; type: string; severity: string; title: string; message: string; incidentId: string | null; trackingNumber: string | null; metadata: string | null; isRead: boolean; readAt: Date | null; createdAt: Date }) => ({
            ...n,
            metadata: n.metadata ? JSON.parse(n.metadata) : null,
          })),
          count: notifications.length,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /notifications/unread-count — Get unread notification count.
   */
  static async unreadCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const count = await NotificationService.getUnreadCount(userId);

      res.status(200).json({
        status: 'success',
        data: { count },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /notifications/:id/read — Mark a notification as read.
   */
  static async markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const id = req.params.id as string;

      await NotificationService.markAsRead(id, userId);

      res.status(200).json({
        status: 'success',
        message: 'Notification marked as read.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /notifications/read-all — Mark all notifications as read.
   */
  static async markAllRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const count = await NotificationService.markAllAsRead(userId);

      res.status(200).json({
        status: 'success',
        message: `${count} notification(s) marked as read.`,
        data: { count },
      });
    } catch (error) {
      next(error);
    }
  }
}
