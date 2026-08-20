import { Router } from 'express';
import { IncidentController } from '../controllers/incident.controller.js';
import { authenticate, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

// POST /incidents - Report a new incident (authenticated)
router.post('/', authenticate, IncidentController.create);

// GET /incidents/active - List all active incidents (authenticated)
router.get('/active', authenticate, IncidentController.listActive);

// GET /incidents/:id - Get incident by ID (authenticated)
router.get('/:id', authenticate, IncidentController.getById);

// PATCH /incidents/:id/status - Update incident status (dispatchers/admins/responders)
router.patch('/:id/status', authenticate, requireRole('DISPATCHER', 'ADMIN', 'RESPONDER'), IncidentController.updateStatus);

export default router;
