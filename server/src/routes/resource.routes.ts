import { Router } from 'express';
import { ResourceController } from '../controllers/resource.controller.js';
import { authenticate, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

// GET /resources - List all resources with optional filters (authenticated)
router.get('/', authenticate, ResourceController.listAll);

// GET /resources/assigned/:incidentId - Get assigned resources with lifecycle state (authenticated)
router.get('/assigned/:incidentId', authenticate, ResourceController.getAssignedWithLifecycle);

// GET /resources/:id - Get resource by ID (authenticated)
router.get('/:id', authenticate, ResourceController.getById);

// PATCH /resources/:id/status - Update resource status (dispatchers/admins)
router.patch('/:id/status', authenticate, requireRole('DISPATCHER', 'ADMIN'), ResourceController.updateStatus);

// POST /resources/dispatch - Dispatch a resource to an incident (dispatchers/admins)
router.post('/dispatch', authenticate, requireRole('DISPATCHER', 'ADMIN'), ResourceController.dispatch);

// POST /resources/complete - Complete a dispatch assignment (dispatchers/admins/responders)
router.post('/complete', authenticate, requireRole('DISPATCHER', 'ADMIN', 'RESPONDER'), ResourceController.completeDispatch);

// POST /resources/advance-lifecycle - Advance resource lifecycle (dispatchers/admins)
router.post('/advance-lifecycle', authenticate, requireRole('DISPATCHER', 'ADMIN'), ResourceController.advanceLifecycle);

// GET /resources/movement/:incidentId - Get current movement positions for an incident
router.get('/movement/:incidentId', authenticate, ResourceController.getMovementStates);

// POST /resources/movement/:incidentId/advance - Advance all movements for an incident
router.post('/movement/:incidentId/advance', authenticate, ResourceController.advanceMovements);

export default router;
