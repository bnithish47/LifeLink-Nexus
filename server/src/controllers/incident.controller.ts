import type { Request, Response, NextFunction } from 'express';
import { IncidentService } from '../services/incident.service.js';

export class IncidentController {
  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const reporterId = req.user?.id;
      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const result = await IncidentService.create(req.body, reporterId, ipAddress);
      res.status(201).json({
        status: 'success',
        message: 'Incident reported and triaged successfully.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const incident = await IncidentService.getById(id);
      res.status(200).json({
        status: 'success',
        data: { incident },
      });
    } catch (error) {
      next(error);
    }
  }

  static async listActive(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidents = await IncidentService.listActive();
      res.status(200).json({
        status: 'success',
        data: { incidents, count: incidents.length },
      });
    } catch (error) {
      next(error);
    }
  }

  static async listAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { status, incidentType, severity, priority, search } = req.query as Record<string, string | undefined>;
      const incidents = await IncidentService.listAll({
        status,
        incidentType,
        severity,
        priority,
        search,
      });
      res.status(200).json({
        status: 'success',
        data: { incidents, count: incidents.length },
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const { status } = req.body;

      if (!status) {
        res.status(400).json({
          status: 'error',
          message: 'Status field is required in request body.',
        });
        return;
      }

      const id = req.params.id as string;
      const incident = await IncidentService.updateStatus(
        id,
        status,
        userId,
        ipAddress,
      );
      res.status(200).json({
        status: 'success',
        message: `Incident status updated to '${status}'.`,
        data: { incident },
      });
    } catch (error) {
      next(error);
    }
  }
}
