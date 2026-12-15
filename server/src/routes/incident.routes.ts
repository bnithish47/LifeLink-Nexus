import { Router } from 'express';
import { IncidentController } from '../controllers/incident.controller.js';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

// POST /incidents - Report a new incident (public, but optional auth to capture reporterId)
router.post('/', optionalAuth, IncidentController.create);

// GET /incidents - List all incidents with optional filters (authenticated)
router.get('/', authenticate, IncidentController.listAll);

// GET /incidents/active - List active incidents only (authenticated)
router.get('/active', authenticate, IncidentController.listActive);

// GET /incidents/:id - Get incident by ID (authenticated)
router.get('/:id', authenticate, IncidentController.getById);

// PATCH /incidents/:id/status - Update incident status (dispatchers/admins/responders)
router.patch('/:id/status', authenticate, requireRole('DISPATCHER', 'ADMIN', 'RESPONDER'), IncidentController.updateStatus);

export default router;
