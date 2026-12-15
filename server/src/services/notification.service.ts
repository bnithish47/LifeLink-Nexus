import { prisma } from '../repositories/prisma.client.js';
import { logger } from '../utils/logger.js';

// ── Notification Types ──────────────────────────────────────────────────

export const NOTIFICATION_TYPES = {
  CRITICAL_INCIDENT: 'CRITICAL_INCIDENT',
  TRIAGE_RECOMMENDED: 'TRIAGE_RECOMMENDED',
  TRIAGE_ACCEPTED: 'TRIAGE_ACCEPTED',
  TRIAGE_OVERRIDDEN: 'TRIAGE_OVERRIDDEN',
  RESOURCE_DISPATCHED: 'RESOURCE_DISPATCHED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  INCIDENT_ESCALATED: 'INCIDENT_ESCALATED',
  INCIDENT_RESOLVED: 'INCIDENT_RESOLVED',
  SYSTEM: 'SYSTEM',
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

// Severity mapping: notification severity based on incident severity or event type
const SEVERITY_MAP: Record<string, string> = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'INFO',
};

export interface CreateNotificationParams {
  recipientId: string;
  type: NotificationType;
  severity: string;
  title: string;
  message: string;
  incidentId?: string;
  trackingNumber?: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationFilters {
  isRead?: boolean;
  type?: string;
  severity?: string;
}

// ── Notification Service ────────────────────────────────────────────────

export class NotificationService {
  /**
   * Create a notification for a specific user.
   */
  static async create(params: CreateNotificationParams): Promise<void> {
    try {
      await prisma.notification.create({
        data: {
          recipientId: params.recipientId,
          type: params.type,
          severity: params.severity,
          title: params.title,
          message: params.message,
          incidentId: params.incidentId || null,
          trackingNumber: params.trackingNumber || null,
          metadata: params.metadata ? JSON.stringify(params.metadata) : null,
        },
      });
      logger.info(`🔔 NOTIFICATION: [${params.type}] to user:${params.recipientId} — "${params.title}"`);
    } catch (error) {
      logger.error('❌ Failed to create notification', { error: String(error) });
    }
  }

  /**
   * Broadcast a notification to all dispatchers and admins.
   */
  static async broadcast(params: Omit<CreateNotificationParams, 'recipientId'>): Promise<void> {
    try {
      const recipients = await prisma.user.findMany({
        where: { role: { in: ['DISPATCHER', 'ADMIN'] } },
        select: { id: true },
      });

      const data = recipients.map((r) => ({
        recipientId: r.id,
        type: params.type,
        severity: params.severity,
        title: params.title,
        message: params.message,
        incidentId: params.incidentId || null,
        trackingNumber: params.trackingNumber || null,
        metadata: params.metadata ? JSON.stringify(params.metadata) : null,
      }));

      if (data.length > 0) {
        await prisma.notification.createMany({ data });
        logger.info(`🔔 BROADCAST: [${params.type}] to ${data.length} recipients — "${params.title}"`);
      }
    } catch (error) {
      logger.error('❌ Failed to broadcast notification', { error: String(error) });
    }
  }

  /**
   * Get notifications for a user with optional filters.
   */
  static async listForUser(userId: string, filters: NotificationFilters = {}) {
    const where: Record<string, unknown> = { recipientId: userId };

    if (filters.isRead !== undefined) {
      where.isRead = filters.isRead;
    }
    if (filters.type) {
      where.type = filters.type;
    }
    if (filters.severity) {
      where.severity = filters.severity;
    }

    return prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Get unread count for a user.
   */
  static async getUnreadCount(userId: string): Promise<number> {
    return prisma.notification.count({
      where: { recipientId: userId, isRead: false },
    });
  }

  /**
   * Mark a single notification as read.
   */
  static async markAsRead(notificationId: string, userId: string) {
    const notification = await prisma.notification.findUnique({ where: { id: notificationId } });

    if (!notification) {
      throw new Error('Notification not found.');
    }
    if (notification.recipientId !== userId) {
      throw new Error('Access denied.');
    }

    return prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  /**
   * Mark all notifications as read for a user.
   */
  static async markAllAsRead(userId: string): Promise<number> {
    const result = await prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return result.count;
  }

  /**
   * Delete old notifications (cleanup utility).
   */
  static async cleanup(olderThanDays: number = 30): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - olderThanDays);

    const result = await prisma.notification.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });

    return result.count;
  }
}

// ── Convenience: create notifications from incident events ─────────────

export class NotificationTrigger {
  /**
   * New critical incident reported.
   */
  static async onIncidentCreated(incident: {
    id: string;
    trackingNumber: string;
    severity: string;
    priority: string;
    incidentType: string;
    locationDescription: string;
    triageScore: number;
  }) {
    const severityLabel = SEVERITY_MAP[incident.severity] || 'INFO';
    const typeLabels: Record<string, string> = {
      ROAD_ACCIDENT: 'Road Accident',
      FIRE_EXPLOSION: 'Fire / Explosion',
      MEDICAL_EMERGENCY: 'Medical Emergency',
      HAZMAT_SPILL: 'Hazmat Spill',
      STRUCTURAL_COLLAPSE: 'Structural Collapse',
    };

    // Only notify operators for HIGH/CRITICAL incidents, but always create system notification
    if (incident.severity === 'CRITICAL' || incident.severity === 'HIGH') {
      await NotificationService.broadcast({
        type: 'CRITICAL_INCIDENT',
        severity: severityLabel,
        title: `${incident.severity} — ${typeLabels[incident.incidentType] || incident.incidentType}`,
        message: `New ${incident.severity.toLowerCase()} incident ${incident.trackingNumber} reported at ${incident.locationDescription}. Triage score: ${incident.triageScore}/100. Priority: ${incident.priority}.`,
        incidentId: incident.id,
        trackingNumber: incident.trackingNumber,
        metadata: {
          incidentType: incident.incidentType,
          severity: incident.severity,
          priority: incident.priority,
          triageScore: incident.triageScore,
          location: incident.locationDescription,
        },
      });
    }
  }

  /**
   * AI triage recommendation generated.
   */
  static async onTriageRecommended(data: {
    incidentId: string;
    trackingNumber: string;
    recommendedSeverity: string;
    recommendedPriority: string;
    confidenceScore: number;
  }) {
    await NotificationService.broadcast({
      type: 'TRIAGE_RECOMMENDED',
      severity: SEVERITY_MAP[data.recommendedSeverity] || 'INFO',
      title: `AI Triage — ${data.trackingNumber}`,
      message: `AI triage recommendation generated for ${data.trackingNumber}. Recommended: ${data.recommendedPriority} (${data.recommendedSeverity}). Confidence: ${data.confidenceScore}%.`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
      metadata: {
        recommendedSeverity: data.recommendedSeverity,
        recommendedPriority: data.recommendedPriority,
        confidenceScore: data.confidenceScore,
      },
    });
  }

  /**
   * AI recommendation accepted.
   */
  static async onTriageAccepted(data: {
    incidentId: string;
    trackingNumber: string;
    priority: string;
    severity: string;
    operatorName: string;
  }) {
    await NotificationService.broadcast({
      type: 'TRIAGE_ACCEPTED',
      severity: SEVERITY_MAP[data.severity] || 'INFO',
      title: `Triage Accepted — ${data.trackingNumber}`,
      message: `${data.operatorName} accepted AI recommendation for ${data.trackingNumber}. Incident set to ${data.priority} (${data.severity}).`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
    });
  }

  /**
   * AI recommendation overridden.
   */
  static async onTriageOverridden(data: {
    incidentId: string;
    trackingNumber: string;
    overridePriority: string;
    overrideSeverity: string;
    operatorName: string;
    overrideReason: string;
  }) {
    await NotificationService.broadcast({
      type: 'TRIAGE_OVERRIDDEN',
      severity: SEVERITY_MAP[data.overrideSeverity] || 'INFO',
      title: `Triage Overridden — ${data.trackingNumber}`,
      message: `${data.operatorName} overrode AI recommendation for ${data.trackingNumber}. New: ${data.overridePriority} (${data.overrideSeverity}). Reason: ${data.overrideReason.slice(0, 100)}.`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
      metadata: {
        overridePriority: data.overridePriority,
        overrideSeverity: data.overrideSeverity,
        overrideReason: data.overrideReason,
      },
    });
  }

  /**
   * Resource dispatched to incident.
   */
  static async onResourceDispatched(data: {
    incidentId: string;
    trackingNumber: string;
    resourceName: string;
    resourceCallSign: string;
    dispatcherName: string;
  }) {
    await NotificationService.broadcast({
      type: 'RESOURCE_DISPATCHED',
      severity: 'HIGH',
      title: `Resource Dispatched — ${data.trackingNumber}`,
      message: `${data.resourceName} (${data.resourceCallSign}) dispatched to ${data.trackingNumber} by ${data.dispatcherName}.`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
      metadata: {
        resourceName: data.resourceName,
        resourceCallSign: data.resourceCallSign,
        dispatcherName: data.dispatcherName,
      },
    });
  }

  /**
   * Incident status changed.
   */
  static async onStatusChanged(data: {
    incidentId: string;
    trackingNumber: string;
    fromStatus: string;
    toStatus: string;
    severity: string;
    operatorName: string;
  }) {
    const statusSeverity: Record<string, string> = {
      TRIAGED: 'MEDIUM',
      DISPATCHED: 'HIGH',
      EN_ROUTE: 'HIGH',
      ARRIVED: 'HIGH',
      RESOLVED: 'INFO',
      CANCELLED: 'INFO',
    };

    await NotificationService.broadcast({
      type: 'STATUS_CHANGED',
      severity: statusSeverity[data.toStatus] || SEVERITY_MAP[data.severity] || 'INFO',
      title: `${data.fromStatus} → ${data.toStatus} — ${data.trackingNumber}`,
      message: `Incident ${data.trackingNumber} status changed from ${data.fromStatus} to ${data.toStatus} by ${data.operatorName}.`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
      metadata: {
        fromStatus: data.fromStatus,
        toStatus: data.toStatus,
      },
    });
  }

  /**
   * Incident resolved.
   */
  static async onIncidentResolved(data: {
    incidentId: string;
    trackingNumber: string;
    operatorName: string;
  }) {
    await NotificationService.broadcast({
      type: 'INCIDENT_RESOLVED',
      severity: 'INFO',
      title: `Incident Resolved — ${data.trackingNumber}`,
      message: `Incident ${data.trackingNumber} has been resolved by ${data.operatorName}.`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
    });
  }

  /**
   * Resources released from incident.
   */
  static async onResourcesReleased(data: {
    incidentId: string;
    trackingNumber: string;
    resourceNames: string[];
    count: number;
  }) {
    await NotificationService.broadcast({
      type: 'STATUS_CHANGED',
      severity: 'INFO',
      title: `Resources Released — ${data.trackingNumber}`,
      message: `${data.count} resource(s) released from ${data.trackingNumber}: ${data.resourceNames.join(', ')}. Status: AVAILABLE.`,
      incidentId: data.incidentId,
      trackingNumber: data.trackingNumber,
      metadata: {
        releasedResources: data.resourceNames,
        count: data.count,
      },
    });
  }
}
