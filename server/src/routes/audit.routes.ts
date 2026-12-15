import { Router } from 'express';
import { AuditController } from '../controllers/audit.controller.js';
import { authenticate, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

// GET /audit/incident/:incidentId - Get timeline for an incident (authenticated)
router.get('/incident/:incidentId', authenticate, AuditController.getIncidentTimeline);

// GET /audit/logs - List audit logs with filters (admin/dispatcher only)
router.get('/logs', authenticate, requireRole('DISPATCHER', 'ADMIN'), AuditController.listLogs);

export default router;
