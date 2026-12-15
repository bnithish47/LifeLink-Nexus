import { Router } from 'express';
import { AnalyticsController } from '../controllers/analytics.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// GET /analytics — Get aggregated analytics data (authenticated)
router.get('/', authenticate, AnalyticsController.getAnalytics);

export default router;
