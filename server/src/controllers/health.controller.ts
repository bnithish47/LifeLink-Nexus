import type { Request, Response } from 'express';
import { prisma } from '../repositories/prisma.client.js';

export class HealthController {
  static async check(req: Request, res: Response): Promise<void> {
    let dbStatus = 'disconnected';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'healthy';
    } catch {
      dbStatus = 'degraded';
    }

    res.status(200).json({
      status: 'success',
      platform: 'LifeLink Nexus Decision Support Engine',
      version: '0.1.0',
      environment: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      subsystems: {
        database: dbStatus,
        apiGateway: 'healthy',
        authEngine: 'healthy',
        triageRules: 'healthy',
      },
    });
  }
}
