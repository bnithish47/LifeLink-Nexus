import type { Request, Response, NextFunction } from 'express';
import { AnalyticsService } from '../services/analytics.service.js';
import { BadRequestError } from '../utils/errors.js';

const VALID_INCIDENT_TYPES = ['ROAD_ACCIDENT', 'FIRE_EXPLOSION', 'MEDICAL_EMERGENCY', 'HAZMAT_SPILL', 'STRUCTURAL_COLLAPSE'];
const VALID_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const VALID_STATUSES = ['REPORTED', 'TRIAGED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESOLVED', 'CANCELLED'];
const VALID_PRIORITIES = ['ESI_1', 'ESI_2', 'ESI_3', 'ESI_4', 'ESI_5'];

export class AnalyticsController {
  static async getAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { dateFrom, dateTo, incidentType, severity, status, priority } =
        req.query as Record<string, string | undefined>;

      // Validate filter values
      if (incidentType && !VALID_INCIDENT_TYPES.includes(incidentType)) {
        throw new BadRequestError(`Invalid incidentType '${incidentType}'. Valid: ${VALID_INCIDENT_TYPES.join(', ')}`);
      }
      if (severity && !VALID_SEVERITIES.includes(severity)) {
        throw new BadRequestError(`Invalid severity '${severity}'. Valid: ${VALID_SEVERITIES.join(', ')}`);
      }
      if (status && !VALID_STATUSES.includes(status)) {
        throw new BadRequestError(`Invalid status '${status}'. Valid: ${VALID_STATUSES.join(', ')}`);
      }
      if (priority && !VALID_PRIORITIES.includes(priority)) {
        throw new BadRequestError(`Invalid priority '${priority}'. Valid: ${VALID_PRIORITIES.join(', ')}`);
      }

      // Validate date formats
      if (dateFrom && isNaN(Date.parse(dateFrom))) {
        throw new BadRequestError('Invalid dateFrom format. Use YYYY-MM-DD.');
      }
      if (dateTo && isNaN(Date.parse(dateTo))) {
        throw new BadRequestError('Invalid dateTo format. Use YYYY-MM-DD.');
      }

      const analytics = await AnalyticsService.getAnalytics({
        dateFrom,
        dateTo,
        incidentType,
        severity,
        status,
        priority,
      });

      res.status(200).json({
        status: 'success',
        data: analytics,
      });
    } catch (error) {
      next(error);
    }
  }
}
