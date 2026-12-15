import { Router } from 'express';
import authRoutes from './auth.routes.js';
import healthRoutes from './health.routes.js';
import incidentRoutes from './incident.routes.js';
import resourceRoutes from './resource.routes.js';
import hospitalRoutes from './hospital.routes.js';
import auditRoutes from './audit.routes.js';
import analyticsRoutes from './analytics.routes.js';
import aiTriageRoutes from './aiTriage.routes.js';
import notificationRoutes from './notification.routes.js';
import responseSimulationRoutes from './responseSimulation.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/incidents', incidentRoutes);
apiRouter.use('/resources', resourceRoutes);
apiRouter.use('/hospitals', hospitalRoutes);
apiRouter.use('/audit', auditRoutes);
apiRouter.use('/analytics', analyticsRoutes);
apiRouter.use('/ai-triage', aiTriageRoutes);
apiRouter.use('/notifications', notificationRoutes);
apiRouter.use('/simulation', responseSimulationRoutes);

export default apiRouter;
