import { Router } from 'express';
import { ResponseSimulationController } from '../controllers/responseSimulation.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// Public: citizens can view and initialize simulation state
router.get('/:incidentId/state', ResponseSimulationController.getState);
router.get('/:incidentId/timeline', ResponseSimulationController.getTimeline);
router.post('/:incidentId/initialize', ResponseSimulationController.initialize);

// Protected: only authenticated dispatchers can advance simulation
router.post('/:incidentId/advance', authenticate, ResponseSimulationController.advance);
router.post('/:incidentId/dispatch-all', authenticate, ResponseSimulationController.dispatchAll);

export default router;
