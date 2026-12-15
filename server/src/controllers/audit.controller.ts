import type { Request, Response, NextFunction } from 'express';
import { AuditService } from '../services/audit.service.js';

export class AuditController {
  /**
   * GET /audit/incident/:incidentId — Get the full audit timeline for an incident.
   * Combines audit logs with dispatch assignment timestamps for a complete lifecycle view.
   */
  static async getIncidentTimeline(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      const timeline = await AuditService.getIncidentTimeline(incidentId);
      res.status(200).json({
        status: 'success',
        data: { timeline, count: timeline.length },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /audit/logs — Get audit logs with optional filters (admin/dispatcher only).
   */
  static async listLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { entityType, entityId, action, userId } = req.query as Record<string, string | undefined>;
      const logs = await AuditService.listLogs({ entityType, entityId, action, userId });
      res.status(200).json({
        status: 'success',
        data: { logs, count: logs.length },
      });
    } catch (error) {
      next(error);
    }
  }
}
