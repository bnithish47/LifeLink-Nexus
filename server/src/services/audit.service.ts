import { prisma } from '../repositories/prisma.client.js';
import { logger } from '../utils/logger.js';

export interface AuditParams {
  userId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  payloadBefore?: Record<string, unknown> | null;
  payloadAfter?: Record<string, unknown> | null;
  ipAddress?: string;
}

export class AuditService {
  static async log(params: AuditParams): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          userId: params.userId || null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId || null,
          payloadBefore: params.payloadBefore ? JSON.stringify(params.payloadBefore) : null,
          payloadAfter: params.payloadAfter ? JSON.stringify(params.payloadAfter) : null,
          ipAddress: params.ipAddress || null,
        },
      });
      logger.info(`📋 AUDIT: [${params.action}] on ${params.entityType}:${params.entityId || 'N/A'} by user:${params.userId || 'System'}`);
    } catch (error) {
      logger.error('❌ Audit Service failed to persist audit record', { error: String(error) });
    }
  }
}
