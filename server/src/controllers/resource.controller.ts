import type { Request, Response, NextFunction } from 'express';
import { ResourceService } from '../services/resource.service.js';
import { MovementService } from '../services/movement.service.js';

export class ResourceController {
  static async listAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { type, status, location, capability, search } = req.query as Record<string, string | undefined>;
      const resources = await ResourceService.listAll({ type, status, location, capability, search });
      res.status(200).json({
        status: 'success',
        data: { resources, count: resources.length },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const resource = await ResourceService.getById(id);
      res.status(200).json({
        status: 'success',
        data: { resource },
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
          message: 'Status field is required.',
        });
        return;
      }

      const id = req.params.id as string;
      const resource = await ResourceService.updateStatus(id, status, userId, ipAddress);
      res.status(200).json({
        status: 'success',
        message: `Resource status updated to '${status}'.`,
        data: { resource },
      });
    } catch (error) {
      next(error);
    }
  }

  static async dispatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const { resourceId, incidentId, hospitalId } = req.body;

      if (!resourceId || !incidentId) {
        res.status(400).json({
          status: 'error',
          message: 'resourceId and incidentId are required.',
        });
        return;
      }

      const assignment = await ResourceService.dispatch(resourceId, incidentId, hospitalId, userId!, ipAddress);
      res.status(201).json({
        status: 'success',
        message: 'Resource dispatched successfully.',
        data: { assignment },
      });
    } catch (error) {
      next(error);
    }
  }

  static async completeDispatch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const { assignmentId } = req.body;

      if (!assignmentId) {
        res.status(400).json({
          status: 'error',
          message: 'assignmentId is required.',
        });
        return;
      }

      const result = await ResourceService.completeDispatch(assignmentId, userId!, ipAddress);
      res.status(200).json({
        status: 'success',
        message: 'Dispatch completed. Resource is now available.',
        data: { assignment: result },
      });
    } catch (error) {
      next(error);
    }
  }

  static async advanceLifecycle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const { assignmentId } = req.body;

      if (!assignmentId) {
        res.status(400).json({
          status: 'error',
          message: 'assignmentId is required.',
        });
        return;
      }

      const result = await ResourceService.advanceResourceLifecycle(assignmentId, userId!, ipAddress);
      res.status(200).json({
        status: 'success',
        message: `Resource lifecycle advanced to '${result.lifecycle.currentStatus}'.`,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getAssignedWithLifecycle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      if (!incidentId) {
        res.status(400).json({ status: 'error', message: 'incidentId is required.' });
        return;
      }
      const result = await ResourceService.getAssignedResourcesWithLifecycle(incidentId);
      res.status(200).json({
        status: 'success',
        data: { assignments: result, count: result.length },
      });
    } catch (error) {
      next(error);
    }
  }

  // ── Movement Simulation ─────────────────────────────────────────

  static async getMovementStates(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      if (!incidentId) {
        res.status(400).json({ status: 'error', message: 'incidentId is required.' });
        return;
      }
      const states = await MovementService.getMovementStates(incidentId);
      res.status(200).json({
        status: 'success',
        data: { movements: states, count: states.length },
      });
    } catch (error) {
      next(error);
    }
  }

  static async advanceMovements(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const incidentId = req.params.incidentId as string;
      if (!incidentId) {
        res.status(400).json({ status: 'error', message: 'incidentId is required.' });
        return;
      }
      const states = await MovementService.advanceAllMovements(incidentId);
      res.status(200).json({
        status: 'success',
        data: { movements: states, count: states.length },
      });
    } catch (error) {
      next(error);
    }
  }
}
