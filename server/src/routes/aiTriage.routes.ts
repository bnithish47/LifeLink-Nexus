import { Router } from 'express';
import { AiTriageController } from '../controllers/aiTriage.controller.js';
import { authenticate, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

// POST /ai-triage/:incidentId/generate — Generate AI triage recommendation (authenticated)
router.post('/:incidentId/generate', authenticate, AiTriageController.generate);

// GET /ai-triage/:incidentId — Get latest recommendation (authenticated)
router.get('/:incidentId', authenticate, AiTriageController.getRecommendation);

// GET /ai-triage/:incidentId/history — Get recommendation history (authenticated)
router.get('/:incidentId/history', authenticate, AiTriageController.getHistory);

// POST /ai-triage/:recommendationId/accept — Accept recommendation (dispatcher/admin)
router.post('/:recommendationId/accept', authenticate, requireRole('DISPATCHER', 'ADMIN', 'RESPONDER'), AiTriageController.accept);

// POST /ai-triage/:recommendationId/override — Override recommendation (dispatcher/admin)
router.post('/:recommendationId/override', authenticate, requireRole('DISPATCHER', 'ADMIN'), AiTriageController.override);

export default router;
