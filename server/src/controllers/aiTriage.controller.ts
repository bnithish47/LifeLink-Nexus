import type { Request, Response, NextFunction } from 'express';
import { AiTriageService } from '../services/aiTriage.service.js';

export class AiTriageController {
  static async generate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { incidentId } = req.params;
      const recommendation = await AiTriageService.generateRecommendation(incidentId as string);
      res.status(200).json({
        status: 'success',
        data: { recommendation },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getRecommendation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { incidentId } = req.params;
      const recommendation = await AiTriageService.getRecommendation(incidentId as string);
      res.status(200).json({
        status: 'success',
        data: { recommendation },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { incidentId } = req.params;
      const history = await AiTriageService.getRecommendationHistory(incidentId as string);
      res.status(200).json({
        status: 'success',
        data: { history, count: history.length },
      });
    } catch (error) {
      next(error);
    }
  }

  static async accept(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ status: 'error', message: 'Authentication required.' });
        return;
      }
      const { recommendationId } = req.params;
      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const result = await AiTriageService.acceptRecommendation(recommendationId as string, userId, ipAddress);
      res.status(200).json({
        status: 'success',
        message: 'AI recommendation accepted. Incident priority/severity updated.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async override(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ status: 'error', message: 'Authentication required.' });
        return;
      }
      const { recommendationId } = req.params;
      const { severity, priority, overrideReason } = req.body;

      if (!severity || !priority || !overrideReason) {
        res.status(400).json({
          status: 'error',
          message: 'severity, priority, and overrideReason are required.',
        });
        return;
      }

      const ipAddress = typeof req.ip === 'string' ? req.ip : undefined;
      const result = await AiTriageService.overrideRecommendation(
        recommendationId as string,
        userId,
        { severity, priority, overrideReason },
        ipAddress,
      );
      res.status(200).json({
        status: 'success',
        message: 'AI recommendation overridden. Incident updated with operator decision.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
