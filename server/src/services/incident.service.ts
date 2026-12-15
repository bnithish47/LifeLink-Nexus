import { z } from 'zod';
import { prisma } from '../repositories/prisma.client.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { AuditService } from './audit.service.js';
import { NotificationTrigger } from './notification.service.js';
import { syncResourceStatusFromAssignments } from './resource.service.js';

// ── Incident Triage Scoring ────────────────────────────────────────────────

interface TriageResult {
  triageScore: number;
  priority: string;
  severity: string;
  triageReasoning: string;
  recommendedResources: string[];
}

const ALLOWED_STATUSES = [
  'REPORTED',
  'TRIAGED',
  'DISPATCHED',
  'EN_ROUTE',
  'ARRIVED',
  'RESOLVED',
  'CANCELLED',
] as const;

type IncidentStatus = (typeof ALLOWED_STATUSES)[number];

const VALID_STATUS_TRANSITIONS: Record<IncidentStatus, readonly IncidentStatus[]> = {
  REPORTED: ['TRIAGED', 'CANCELLED'],
  TRIAGED: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['EN_ROUTE', 'CANCELLED'],
  EN_ROUTE: ['ARRIVED', 'CANCELLED'],
  ARRIVED: ['RESOLVED', 'CANCELLED'],
  RESOLVED: [],
  CANCELLED: [],
};

const ESI_LEVELS = [
  { min: 80, priority: 'ESI_1', severity: 'CRITICAL' },
  { min: 60, priority: 'ESI_2', severity: 'HIGH' },
  { min: 35, priority: 'ESI_3', severity: 'MEDIUM' },
  { min: 15, priority: 'ESI_4', severity: 'LOW' },
  { min: 0, priority: 'ESI_5', severity: 'LOW' },
] as const;

function computeTriage(
  unconsciousCount: number,
  casualtyCount: number,
  hasTrauma: boolean,
  hasFire: boolean,
  hasHazmat: boolean,
  hasRoadBlockage: boolean,
  incidentType: string,
): TriageResult {
  let score = 0;
  const factors: string[] = [];

  if (unconsciousCount > 0) {
    score += 40;
    factors.push(`Unconscious casualty detected (+40) [count: ${unconsciousCount}]`);
  }
  if (casualtyCount > 1) {
    score += 20;
    factors.push(`Multiple casualties reported (+20) [count: ${casualtyCount}]`);
  }
  if (hasTrauma) {
    score += 20;
    factors.push('Trauma injuries present (+20)');
  }
  if (hasFire) {
    score += 15;
    factors.push('Active fire reported (+15)');
  }
  if (hasHazmat) {
    score += 15;
    factors.push('Hazardous material spill detected (+15)');
  }
  if (hasRoadBlockage) {
    score += 10;
    factors.push('Road blockage reported (+10)');
  }

  score = Math.min(score, 100);

  let priority = 'ESI_5';
  let severity = 'LOW';
  for (const level of ESI_LEVELS) {
    if (score >= level.min) {
      priority = level.priority;
      severity = level.severity;
      break;
    }
  }

  const reasoning =
    factors.length > 0
      ? `Triage score ${score}/100 based on: ${factors.join('; ')}. Assigned ${priority} (${severity}).`
      : `Triage score 0/100. No elevated risk factors detected for incident type ${incidentType}. Assigned ${priority} (${severity}).`;

  const resources: string[] = [];
  resources.push('AMBULANCE');
  if (hasFire) resources.push('FIRE_STATION');
  if (hasHazmat) resources.push('FIRE_STATION', 'HAZMAT_UNIT');
  if (incidentType === 'ROAD_ACCIDENT' || hasRoadBlockage) resources.push('POLICE');
  if (severity === 'CRITICAL') resources.push('TRAUMA_TEAM');

  return {
    triageScore: score,
    priority,
    severity,
    triageReasoning: reasoning,
    recommendedResources: [...new Set(resources)],
  };
}

// ── Input Schemas ──────────────────────────────────────────────────────────

export const CreateIncidentSchema = z.object({
  incidentType: z.enum([
    'ROAD_ACCIDENT',
    'FIRE_EXPLOSION',
    'MEDICAL_EMERGENCY',
    'HAZMAT_SPILL',
    'STRUCTURAL_COLLAPSE',
  ]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationSource: z.enum(['GPS', 'manual', 'demo']).default('manual'),
  locationDescription: z.string().min(3).max(500),
  chiefComplaint: z.string().min(3).max(1000),
  casualtyCount: z.number().int().min(0).default(0),
  unconsciousCount: z.number().int().min(0).default(0),
  hasFire: z.boolean().default(false),
  hasHazmat: z.boolean().default(false),
  hasTrauma: z.boolean().default(false),
  hasRoadBlockage: z.boolean().default(false),
  notes: z.string().max(2000).optional(),
});

export const UpdateStatusSchema = z.object({
  status: z.enum(ALLOWED_STATUSES),
});

export type CreateIncidentDTO = z.infer<typeof CreateIncidentSchema>;
export type UpdateStatusDTO = z.infer<typeof UpdateStatusSchema>;

// ── Service ────────────────────────────────────────────────────────────────

export class IncidentService {
  // ── Resource Auto-Release ──────────────────────────────────────────
  static async releaseResources(incidentId: string, userId?: string, ipAddress?: string) {
    const activeAssignments = await prisma.dispatchAssignment.findMany({
      where: {
        incidentId,
        status: 'ACTIVE',
      },
      include: {
        resource: { select: { id: true, name: true, callSign: true, status: true } },
        incident: { select: { id: true, trackingNumber: true } },
      },
    });

    if (activeAssignments.length === 0) return;

    const resourceIds = activeAssignments.map((a) => a.resourceId);

    // Complete all dispatch assignments and clear movement fields
    await prisma.$transaction([
      // Mark all assignments as COMPLETED and stop all movement
      prisma.dispatchAssignment.updateMany({
        where: {
          incidentId,
          status: 'ACTIVE',
        },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          movementPhase: 'IDLE',
        },
      }),
    ]);

    // Release resources — syncResourceStatusFromAssignments checks for other active
    // assignments and only sets AVAILABLE if no other active dispatch exists.
    for (const resourceId of resourceIds) {
      try {
        await syncResourceStatusFromAssignments(resourceId);
      } catch {
        // Release failure is non-fatal
      }
    }

    // Audit log for resource release
    await AuditService.log({
      userId,
      action: 'RESOURCES_RELEASED',
      entityType: 'DispatchAssignment',
      entityId: incidentId,
      payloadAfter: {
        releasedResources: activeAssignments.map((a) => ({
          resourceId: a.resourceId,
          resourceName: a.resource.name,
          callSign: a.resource.callSign,
        })),
        reason: 'Incident resolved/cancelled',
      },
      ipAddress,
    });

    // Notify about resource release
    await NotificationTrigger.onResourcesReleased({
      incidentId,
      trackingNumber: activeAssignments[0]?.incident?.trackingNumber || incidentId,
      resourceNames: activeAssignments.map((a) => a.resource.name),
      count: activeAssignments.length,
    });
  }

  static async create(dto: CreateIncidentDTO, reporterId?: string, ipAddress?: string) {
    const validated = CreateIncidentSchema.parse(dto);

    if (validated.unconsciousCount > validated.casualtyCount) {
      throw new BadRequestError(
        'Unconscious count cannot exceed total casualty count.',
      );
    }

    const trackingNumber = `LL-${Date.now()}-${Math.floor(
      Math.random() * 1000,
    )
      .toString()
      .padStart(3, '0')}`;

    const triage = computeTriage(
      validated.unconsciousCount,
      validated.casualtyCount,
      validated.hasTrauma,
      validated.hasFire,
      validated.hasHazmat,
      validated.hasRoadBlockage,
      validated.incidentType,
    );

    const incident = await prisma.emergencyIncident.create({
      data: {
        trackingNumber,
        incidentType: validated.incidentType,
        latitude: validated.latitude,
        longitude: validated.longitude,
        locationSource: validated.locationSource,
        locationDescription: validated.locationDescription,
        chiefComplaint: validated.chiefComplaint,
        casualtyCount: validated.casualtyCount,
        unconsciousCount: validated.unconsciousCount,
        hasFire: validated.hasFire,
        hasHazmat: validated.hasHazmat,
        hasTrauma: validated.hasTrauma,
        hasRoadBlockage: validated.hasRoadBlockage,
        notes: validated.notes,
        reporterId: reporterId ?? null,
        status: 'TRIAGED',
        priority: triage.priority,
        severity: triage.severity,
        triageScore: triage.triageScore,
        triageReasoning: triage.triageReasoning,
        recommendedResources: JSON.stringify(triage.recommendedResources),
      },
    });

    await AuditService.log({
      userId: reporterId,
      action: 'INCIDENT_CREATED',
      entityType: 'EmergencyIncident',
      entityId: incident.id,
      payloadAfter: {
        trackingNumber: incident.trackingNumber,
        incidentType: incident.incidentType,
        status: incident.status,
        triageScore: triage.triageScore,
        priority: triage.priority,
        severity: triage.severity,
      },
      ipAddress,
    });

    // Trigger notification for new incident
    await NotificationTrigger.onIncidentCreated({
      id: incident.id,
      trackingNumber: incident.trackingNumber,
      severity: triage.severity,
      priority: triage.priority,
      incidentType: incident.incidentType,
      locationDescription: incident.locationDescription,
      triageScore: triage.triageScore,
    });

    return { incident, triage };
  }

  static async getById(id: string) {
    const incident = await prisma.emergencyIncident.findUnique({
      where: { id },
      include: {
        assignedResource: true,
        assignedHospital: true,
        dispatchAssignments: {
          include: {
            resource: true,
            hospital: true,
          },
        },
      },
    });

    if (!incident) {
      throw new NotFoundError('Emergency incident not found.');
    }

    return incident;
  }

  static async listActive() {
    return prisma.emergencyIncident.findMany({
      where: {
        status: {
          notIn: ['RESOLVED', 'CANCELLED'],
        },
      },
      orderBy: [
        { severity: 'desc' },
        { reportedTimestamp: 'desc' },
      ],
      include: {
        assignedResource: true,
        assignedHospital: true,
      },
    });
  }

  static async listAll(filters?: {
    status?: string;
    incidentType?: string;
    severity?: string;
    priority?: string;
    search?: string;
  }) {
    const where: Record<string, unknown> = {};

    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.incidentType) {
      where.incidentType = filters.incidentType;
    }
    if (filters?.severity) {
      where.severity = filters.severity;
    }
    if (filters?.priority) {
      where.priority = filters.priority;
    }
    if (filters?.search) {
      where.trackingNumber = { contains: filters.search };
    }

    return prisma.emergencyIncident.findMany({
      where,
      orderBy: [
        { severity: 'desc' },
        { reportedTimestamp: 'desc' },
      ],
      include: {
        assignedResource: true,
        assignedHospital: true,
      },
    });
  }

  static async updateStatus(
    id: string,
    newStatus: string,
    userId?: string,
    ipAddress?: string,
  ) {
    if (!ALLOWED_STATUSES.includes(newStatus as IncidentStatus)) {
      throw new BadRequestError(
        `Invalid status '${newStatus}'. Allowed: ${ALLOWED_STATUSES.join(', ')}`,
      );
    }

    const incident = await prisma.emergencyIncident.findUnique({
      where: { id },
    });

    if (!incident) {
      throw new NotFoundError('Emergency incident not found.');
    }

    const currentStatus = incident.status as IncidentStatus;
    const targetStatus = newStatus as IncidentStatus;
    const allowed = VALID_STATUS_TRANSITIONS[currentStatus];

    if (!allowed.includes(targetStatus)) {
      throw new BadRequestError(
        `Cannot transition from '${currentStatus}' to '${targetStatus}'. Allowed transitions: ${allowed.length > 0 ? allowed.join(', ') : 'none (terminal state)'}`
      );
    }

    const payloadBefore = {
      status: incident.status,
      priority: incident.priority,
      severity: incident.severity,
    };

    const updated = await prisma.emergencyIncident.update({
      where: { id },
      data: { status: targetStatus },
    });

    await AuditService.log({
      userId,
      action: 'INCIDENT_STATUS_CHANGED',
      entityType: 'EmergencyIncident',
      entityId: id,
      payloadBefore,
      payloadAfter: { status: targetStatus },
      ipAddress,
    });

    // Trigger status-change notification
    const statusUser = userId
      ? await prisma.user.findUnique({ where: { id: userId }, select: { name: true } })
      : null;
    await NotificationTrigger.onStatusChanged({
      incidentId: id,
      trackingNumber: incident.trackingNumber,
      fromStatus: incident.status,
      toStatus: targetStatus,
      severity: incident.severity,
      operatorName: statusUser?.name || 'System',
    });

    // Trigger resolved notification if applicable
    if (targetStatus === 'RESOLVED') {
      await NotificationTrigger.onIncidentResolved({
        incidentId: id,
        trackingNumber: incident.trackingNumber,
        operatorName: statusUser?.name || 'System',
      });
    }

    // ── Resource Auto-Release on RESOLVED / CANCELLED ────────────────
    if (targetStatus === 'RESOLVED' || targetStatus === 'CANCELLED') {
      await IncidentService.releaseResources(id, userId, ipAddress);
    }

    return updated;
  }
}
