import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// All notification routes require authentication
router.use(authenticate);

// GET /notifications — List notifications for current user
router.get('/', NotificationController.list);

// GET /notifications/unread-count — Get unread count
router.get('/unread-count', NotificationController.unreadCount);

// PATCH /notifications/:id/read — Mark single notification as read
router.patch('/:id/read', NotificationController.markRead);

// PATCH /notifications/read-all — Mark all as read
router.patch('/read-all', NotificationController.markAllRead);

export default router;
