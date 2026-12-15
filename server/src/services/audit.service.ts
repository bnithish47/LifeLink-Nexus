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

// ── Timeline Event Type ──────────────────────────────────────────────

export interface TimelineEvent {
  id: string;
  type: string;          // INCIDENT_CREATED, INCIDENT_STATUS_CHANGED, DISPATCH_COMPLETED, etc.
  action: string;        // Human-readable action
  description: string;   // Detail description
  timestamp: string;     // ISO datetime
  actor: string;         // User name or 'System' / 'Public Reporter'
  actorRole?: string;
  metadata?: Record<string, unknown>;
}

// ── Mapping from audit action to human-readable ─────────────────────────

const ACTION_LABELS: Record<string, { action: string; icon: string }> = {
  INCIDENT_CREATED:          { action: 'Incident Reported',          icon: 'siren' },
  INCIDENT_STATUS_CHANGED:   { action: 'Status Changed',            icon: 'radio' },
  RESOURCE_DISPATCHED:       { action: 'Resource Dispatched',        icon: 'truck' },
  DISPATCH_COMPLETED:        { action: 'Dispatch Completed',         icon: 'check' },
  RESOURCE_STATUS_UPDATE:    { action: 'Resource Status Updated',    icon: 'circle' },
  RESOURCE_LIFECYCLE_ADVANCED: { action: 'Resource Lifecycle Advanced', icon: 'truck' },
  AI_TRIAGE_RECOMMENDED:     { action: 'AI Triage Recommended',      icon: 'brain' },
  AI_TRIAGE_ACCEPTED:        { action: 'AI Recommendation Accepted', icon: 'check' },
  AI_TRIAGE_OVERRIDDEN:      { action: 'AI Recommendation Overridden', icon: 'shield' },
  RESOURCES_RELEASED:         { action: 'Resources Released',          icon: 'unlock' },
};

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

  // ── Get full incident timeline ────────────────────────────────────────

  static async getIncidentTimeline(incidentId: string): Promise<TimelineEvent[]> {
    // 1. Get audit logs directly related to the incident
    // First, find AI recommendation IDs for this incident
    const aiRecIds = await prisma.aIRecommendation.findMany({
      where: { incidentId },
      select: { id: true },
    }).then((recs) => recs.map((r) => r.id));

    const incidentLogs = await prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: 'EmergencyIncident', entityId: incidentId },
          { entityType: 'AIRecommendation', entityId: { in: aiRecIds } },
        ],
      },
      include: { user: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'asc' },
    });

    // 2. Get dispatch assignments for this incident
    const assignments = await prisma.dispatchAssignment.findMany({
      where: { incidentId },
      include: {
        resource: { select: { id: true, name: true, callSign: true, type: true } },
        hospital: { select: { id: true, name: true } },
        assignedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { dispatchedAt: 'asc' },
    });

    // 3. Get audit logs for dispatch assignments
    const assignmentIds = assignments.map((a) => a.id);
    const assignmentLogs = assignmentIds.length > 0
      ? await prisma.auditLog.findMany({
          where: {
            entityType: 'DispatchAssignment',
            entityId: { in: assignmentIds },
          },
          include: { user: { select: { id: true, name: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    // 4. Build timeline events
    const events: TimelineEvent[] = [];

    // From audit logs
    for (const log of incidentLogs) {
      const label = ACTION_LABELS[log.action] || { action: log.action, icon: 'circle' };
      const after = log.payloadAfter ? JSON.parse(log.payloadAfter) : null;
      const before = log.payloadBefore ? JSON.parse(log.payloadBefore) : null;

      let description = '';
      if (log.action === 'INCIDENT_CREATED') {
        description = after
          ? `Triage Score: ${after.triageScore}/100 | Priority: ${after.priority} | Severity: ${after.severity}`
          : 'Emergency incident reported and triaged.';
      } else if (log.action === 'INCIDENT_STATUS_CHANGED') {
        const from = before?.status || 'unknown';
        const to = after?.status || 'unknown';
        description = `Status updated from ${from} to ${to}`;
      } else if (log.action === 'AI_TRIAGE_RECOMMENDED') {
        description = after
          ? `AI recommended Priority: ${after.recommendedPriority} | Severity: ${after.recommendedSeverity} | Confidence: ${after.confidenceScore}% | Resources: ${(after.recommendedResources || []).join(', ')}`
          : 'AI triage recommendation generated.';
      } else if (log.action === 'AI_TRIAGE_ACCEPTED') {
        description = after
          ? `Operator accepted AI recommendation — Incident updated to Priority: ${after.recommendedPriority} | Severity: ${after.recommendedSeverity}`
          : 'AI recommendation accepted.';
      } else if (log.action === 'AI_TRIAGE_OVERRIDDEN') {
        description = after
          ? `Operator overrode AI recommendation — New Priority: ${after.overridePriority} | Severity: ${after.overrideSeverity} | Reason: ${after.overrideReason}`
          : 'AI recommendation overridden.';
      }

      events.push({
        id: log.id,
        type: log.action,
        action: label.action,
        description,
        timestamp: log.createdAt.toISOString(),
        actor: log.user?.name || (log.userId ? 'Unknown User' : 'System'),
        actorRole: log.user?.role,
        metadata: after,
      });
    }

    // From dispatch assignment timestamps
    for (const assignment of assignments) {
      const resourceName = assignment.resource.name;
      const resourceCallSign = assignment.resource.callSign;
      const dispatcherName = assignment.assignedBy.name;

      // Dispatch event
      events.push({
        id: `dispatch-${assignment.id}`,
        type: 'DISPATCH_EVENT',
        action: 'Resource Dispatched',
        description: `${resourceName} (${resourceCallSign}) dispatched by ${dispatcherName} to ${assignment.hospital?.name || 'hospital'}`,
        timestamp: assignment.dispatchedAt.toISOString(),
        actor: dispatcherName,
        actorRole: assignment.assignedBy.role,
        metadata: {
          resourceId: assignment.resourceId,
          resourceName,
          resourceCallSign,
          hospitalName: assignment.hospital?.name,
          assignmentStatus: assignment.status,
        },
      });

      // Arrived event
      if (assignment.arrivedAt) {
        events.push({
          id: `arrived-${assignment.id}`,
          type: 'RESOURCE_ARRIVED',
          action: 'Resource On Scene',
          description: `${resourceName} (${resourceCallSign}) arrived at scene`,
          timestamp: assignment.arrivedAt.toISOString(),
          actor: resourceName,
          metadata: { resourceId: assignment.resourceId },
        });
      }

      // Completed event
      if (assignment.completedAt) {
        events.push({
          id: `completed-${assignment.id}`,
          type: 'DISPATCH_COMPLETED',
          action: 'Dispatch Completed',
          description: `${resourceName} (${resourceCallSign}) dispatch completed — resource returned to AVAILABLE`,
          timestamp: assignment.completedAt.toISOString(),
          actor: resourceName,
          metadata: { resourceId: assignment.resourceId },
        });
      }
    }

    // From assignment audit logs (avoid duplicates from incident logs)
    const existingIds = new Set(events.map((e) => e.id));
    for (const log of assignmentLogs) {
      if (existingIds.has(log.id)) continue;
      const label = ACTION_LABELS[log.action] || { action: log.action, icon: 'circle' };
      const after = log.payloadAfter ? JSON.parse(log.payloadAfter) : null;

      events.push({
        id: log.id,
        type: log.action,
        action: label.action,
        description: log.action === 'DISPATCH_COMPLETED'
          ? 'Resource dispatch marked as completed'
          : log.action === 'RESOURCE_DISPATCHED'
          ? `Resource dispatched to incident`
          : label.action,
        timestamp: log.createdAt.toISOString(),
        actor: log.user?.name || 'System',
        actorRole: log.user?.role,
        metadata: after,
      });
    }

    // 5. Get response events from simulation
    const responseEvents = await prisma.responseEvent.findMany({
      where: { incidentId },
      orderBy: { timestamp: 'asc' },
    });

    const existingEventIds = new Set(events.map((e) => e.id));
    for (const re of responseEvents) {
      const reId = `response-event-${re.id}`;
      if (existingEventIds.has(reId)) continue;

      const resourceLabels: Record<string, string> = {
        AMBULANCE: 'Ambulance',
        HOSPITAL: 'Hospital',
        POLICE: 'Police Unit',
        FIRE_STATION: 'Fire Unit',
        BLOOD_BANK: 'Blood Bank',
        SYSTEM: 'System',
      };
      const resourceLabel = resourceLabels[re.resourceType] || re.resourceType;

      events.push({
        id: reId,
        type: 'RESOURCE_LIFECYCLE',
        action: `${resourceLabel}: ${re.action}`,
        description: re.description || `${re.fromStatus || 'PENDING'} → ${re.toStatus}`,
        timestamp: re.timestamp.toISOString(),
        actor: re.resourceName || resourceLabel,
        metadata: {
          resourceType: re.resourceType,
          resourceName: re.resourceName,
          fromStatus: re.fromStatus,
          toStatus: re.toStatus,
        },
      });
    }

    // Sort by timestamp
    events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    return events;
  }

  // ── List audit logs with filters ─────────────────────────────────────

  static async listLogs(filters: {
    entityType?: string;
    entityId?: string;
    action?: string;
    userId?: string;
  }) {
    const where: Record<string, unknown> = {};
    if (filters.entityType) where.entityType = filters.entityType;
    if (filters.entityId) where.entityId = filters.entityId;
    if (filters.action) where.action = filters.action;
    if (filters.userId) where.userId = filters.userId;

    return prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
