import type { Request, Response, NextFunction } from 'express';
import { ResponseSimulationService } from '../services/responseSimulation.service.js';

export class ResponseSimulationController {
  /**
   * GET /api/v1/simulation/:incidentId/state
   * Get current response state for an incident.
   */
  static async getState(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      const state = await ResponseSimulationService.getResponseState(incidentId);
      res.status(200).json({ status: 'success', data: state });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/simulation/:incidentId/advance
   * Advance a resource to its next step.
   * Body: { resourceType: string }
   */
  static async advance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      const { resourceType } = req.body;

      if (!resourceType) {
        res.status(400).json({ status: 'error', message: 'resourceType is required.' });
        return;
      }

      const result = await ResponseSimulationService.advanceResource(incidentId, resourceType);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/simulation/:incidentId/dispatch-all
   * Dispatch all pending resources for an incident.
   */
  static async dispatchAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      const result = await ResponseSimulationService.dispatchAll(incidentId);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/simulation/:incidentId/timeline
   * Get timeline events for an incident.
   */
  static async getTimeline(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      const events = await ResponseSimulationService.getTimeline(incidentId);
      res.status(200).json({ status: 'success', data: { events } });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/simulation/:incidentId/initialize
   * Initialize response state for an incident.
   * Body: { requiredResources?: string[] }
   */
  static async initialize(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      const { requiredResources } = req.body;

      // Update required resources if provided
      if (requiredResources) {
        const { prisma } = await import('../repositories/prisma.client.js');
        await prisma.emergencyIncident.update({
          where: { id: incidentId },
          data: { requiredResources: JSON.stringify(requiredResources) },
        });
      }

      const state = await ResponseSimulationService.initializeResponse(incidentId);
      res.status(200).json({ status: 'success', data: { responseState: state } });
    } catch (error) {
      next(error);
    }
  }
}
