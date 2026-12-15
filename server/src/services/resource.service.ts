import { prisma } from '../repositories/prisma.client.js';
import { NotFoundError, BadRequestError } from '../utils/errors.js';
import { AuditService } from './audit.service.js';
import { NotificationTrigger } from './notification.service.js';
import { ResponseSimulationService } from './responseSimulation.service.js';
import { MovementService } from './movement.service.js';

// Resource status: AVAILABLE, DISPATCHED, EN_ROUTE, ARRIVED, MAINTENANCE, OFFLINE
// Tracks the highest lifecycle stage the resource has reached across all active assignments.
const VALID_RESOURCE_STATUSES = ['AVAILABLE', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'MAINTENANCE', 'OFFLINE'] as const;
const VALID_DISPATCH_STATUSES = ['ACTIVE', 'COMPLETED', 'REASSIGNED'] as const;

// ── Lifecycle → Resource Status Mapping ───────────────────────────────────
// Maps a lifecycle responseState status to the corresponding resource status.
// Uses the most advanced status across all resource types.
const LIFECYCLE_TO_RESOURCE_STATUS: Record<string, string> = {
  PENDING: 'DISPATCHED',
  DISPATCHED: 'DISPATCHED',
  ACCEPTED: 'DISPATCHED',
  EN_ROUTE: 'EN_ROUTE',
  ARRIVED: 'ARRIVED',
  ON_SCENE: 'ARRIVED',
  ACTIVE: 'ARRIVED',
  PATIENT_PICKED_UP: 'ARRIVED',
  TRANSPORTING: 'ARRIVED',
  ARRIVED_AT_HOSPITAL: 'ARRIVED',
  HANDOFF_COMPLETE: 'ARRIVED',
  INCIDENT_SECURED: 'ARRIVED',
  INCIDENT_CONTAINED: 'ARRIVED',
  PATIENT_EXPECTED: 'ARRIVED',
  PATIENT_RECEIVED: 'ARRIVED',
  BLOOD_RESERVED: 'ARRIVED',
  READY_FOR_DISPATCH: 'ARRIVED',
  DELIVERED: 'ARRIVED',
  COMPLETED: 'AVAILABLE',
};

const RESOURCE_STATUS_PRIORITY: Record<string, number> = {
  AVAILABLE: 0,
  DISPATCHED: 1,
  EN_ROUTE: 2,
  ARRIVED: 3,
  MAINTENANCE: 4,
  OFFLINE: 5,
};

/**
 * Derive the highest-priority resource status from a set of lifecycle statuses.
 * Used when multiple assignments exist for the same resource.
 */
function deriveResourceStatusFromLifecycles(lifecycleStatuses: string[]): string {
  let best = 'AVAILABLE';
  for (const status of lifecycleStatuses) {
    const mapped = LIFECYCLE_TO_RESOURCE_STATUS[status] || 'DISPATCHED';
    if ((RESOURCE_STATUS_PRIORITY[mapped] ?? 0) > (RESOURCE_STATUS_PRIORITY[best] ?? 0)) {
      best = mapped;
    }
  }
  return best;
}

/**
 * Update a resource's status based on the lifecycle states of all its active assignments.
 * Only updates if the resource is currently in a lifecycle-derived status (not MAINTENANCE/OFFLINE).
 */
export async function syncResourceStatusFromAssignments(resourceId: string): Promise<void> {
  const resource = await prisma.emergencyResource.findUnique({ where: { id: resourceId } });
  if (!resource) return;

  // Don't overwrite manual statuses (MAINTENANCE, OFFLINE)
  if (resource.status === 'MAINTENANCE' || resource.status === 'OFFLINE') return;

  const activeAssignments = await prisma.dispatchAssignment.findMany({
    where: { resourceId, status: 'ACTIVE' },
    select: { incidentId: true },
  });

  if (activeAssignments.length === 0) {
    // No active assignments — resource should be AVAILABLE
    if (resource.status !== 'AVAILABLE') {
      await prisma.emergencyResource.update({
        where: { id: resourceId },
        data: { status: 'AVAILABLE' },
      });
    }
    return;
  }

  // Gather lifecycle statuses from all active incident responseStates
  // Only read the entry for THIS resource's type (e.g., AMBULANCE)
  const incidentIds = activeAssignments.map((a) => a.incidentId);
  const incidents = await prisma.emergencyIncident.findMany({
    where: { id: { in: incidentIds } },
    select: { id: true, responseState: true },
  });

  const lifecycleStatuses: string[] = [];
  for (const inc of incidents) {
    if (!inc.responseState) continue;
    const state: Record<string, { currentStatus: string }> = JSON.parse(inc.responseState);
    // Only read THIS resource's type entry, not other resource types
    const myTypeState = state[resource.type];
    if (myTypeState?.currentStatus) {
      lifecycleStatuses.push(myTypeState.currentStatus);
    }
  }

  const targetStatus = deriveResourceStatusFromLifecycles(
    lifecycleStatuses.length > 0 ? lifecycleStatuses : ['PENDING']
  );

  if (resource.status !== targetStatus) {
    await prisma.emergencyResource.update({
      where: { id: resourceId },
      data: { status: targetStatus },
    });
  }
}

// ── Resource Listing with Filters ──────────────────────────────────────────

interface ResourceFilters {
  type?: string;
  status?: string;
  location?: string;
  capability?: string;
  search?: string;
}

export class ResourceService {

  // ── Cleanup stale assignments ─────────────────────────────────────────────
  // Completes ACTIVE assignments for RESOLVED/CANCELLED incidents and
  // releases their resources back to AVAILABLE. This prevents the scenario
  // where a resource is stuck in DISPATCHED because its incident was resolved
  // but the assignment was never formally completed.
  static async cleanupStaleAssignments(): Promise<number> {
    // Find all ACTIVE assignments linked to terminal incidents
    const staleAssignments = await prisma.dispatchAssignment.findMany({
      where: {
        status: 'ACTIVE',
        incident: { status: { in: ['RESOLVED', 'CANCELLED'] } },
      },
      include: { resource: { select: { id: true, name: true, status: true } } },
    });

    if (staleAssignments.length === 0) return 0;

    let cleaned = 0;
    for (const assignment of staleAssignments) {
      try {
        // Complete the assignment
        await prisma.dispatchAssignment.update({
          where: { id: assignment.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });

        // Release resource only if it has no OTHER active assignments
        const otherActive = await prisma.dispatchAssignment.count({
          where: {
            resourceId: assignment.resourceId,
            status: 'ACTIVE',
            id: { not: assignment.id },
          },
        });
        if (otherActive === 0 && assignment.resource.status !== 'AVAILABLE') {
          await prisma.emergencyResource.update({
            where: { id: assignment.resourceId },
            data: { status: 'AVAILABLE' },
          });
        }
        cleaned++;
      } catch {
        // Individual cleanup failure is non-fatal
      }
    }
    return cleaned;
  }

  static async listAll(filters: ResourceFilters = {}) {
    // Auto-cleanup: release resources from resolved/cancelled incidents
    await ResourceService.cleanupStaleAssignments().catch(() => {});
    const where: Record<string, unknown> = {};

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.status) {
      where.status = filters.status;
    }

    // Search by name, callSign, or address
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search } },
        { callSign: { contains: filters.search } },
        { address: { contains: filters.search } },
      ];
    }

    // Filter by location (address contains)
    if (filters.location) {
      where.address = { contains: filters.location };
    }

    const resources = await prisma.emergencyResource.findMany({
      where,
      include: {
        hospital: { select: { id: true, name: true, address: true } },
        incidentsAssigned: {
          select: { id: true, trackingNumber: true, status: true, severity: true, incidentType: true },
          where: { status: { notIn: ['RESOLVED', 'CANCELLED'] } },
        },
        dispatchAssignments: {
          select: { id: true, status: true, dispatchedAt: true, arrivedAt: true, completedAt: true },
          orderBy: { dispatchedAt: 'desc' },
          take: 5,
        },
      },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });

    // Filter by capability if specified (post-filter since it's a JSON string)
    if (filters.capability) {
      return resources.filter((r) => {
        if (!r.capabilities) return false;
        const caps: string[] = JSON.parse(r.capabilities);
        return caps.some((c) => c.toUpperCase().includes(filters.capability!.toUpperCase()));
      });
    }

    return resources;
  }

  static async getById(id: string) {
    const resource = await prisma.emergencyResource.findUnique({
      where: { id },
      include: {
        hospital: { select: { id: true, name: true, address: true, phone: true } },
        incidentsAssigned: {
          select: {
            id: true, trackingNumber: true, status: true, severity: true,
            incidentType: true, latitude: true, longitude: true,
            locationDescription: true, chiefComplaint: true,
          },
          orderBy: { reportedTimestamp: 'desc' },
          take: 10,
        },
        dispatchAssignments: {
          select: {
            id: true, status: true, dispatchedAt: true, arrivedAt: true, completedAt: true,
            incident: { select: { id: true, trackingNumber: true, severity: true } },
          },
          orderBy: { dispatchedAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!resource) {
      throw new NotFoundError('Resource not found.');
    }

    return resource;
  }

  static async updateStatus(id: string, status: string, userId?: string, ipAddress?: string) {
    if (!VALID_RESOURCE_STATUSES.includes(status as typeof VALID_RESOURCE_STATUSES[number])) {
      throw new BadRequestError(
        `Invalid status '${status}'. Valid statuses: ${VALID_RESOURCE_STATUSES.join(', ')}.`
      );
    }

    const existing = await prisma.emergencyResource.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Resource not found.');
    }

    const resource = await prisma.emergencyResource.update({
      where: { id },
      data: { status },
    });

    // Audit log
    if (userId) {
      await AuditService.log({
        userId,
        action: 'RESOURCE_STATUS_UPDATE',
        entityType: 'EmergencyResource',
        entityId: id,
        payloadBefore: { status: existing.status },
        payloadAfter: { status },
        ipAddress,
      });
    }

    return resource;
  }

  // ── Dispatch a resource to an incident ─────────────────────────────────

  static async dispatch(
    resourceId: string,
    incidentId: string,
    hospitalId?: string,
    userId?: string,
    ipAddress?: string,
  ) {
    if (!userId) {
      throw new BadRequestError('Authenticated user is required to dispatch a resource.');
    }

    const resource = await prisma.emergencyResource.findUnique({ where: { id: resourceId } });
    if (!resource) throw new NotFoundError('Resource not found.');
    if (resource.status !== 'AVAILABLE') {
      throw new BadRequestError(`Resource '${resource.name}' is currently ${resource.status} and cannot be dispatched.`);
    }

    const incident = await prisma.emergencyIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundError('Incident not found.');
    if (['RESOLVED', 'CANCELLED'].includes(incident.status)) {
      throw new BadRequestError(`Incident '${incident.trackingNumber}' is ${incident.status} and cannot accept dispatches.`);
    }

    // AI recommendation gate: dispatch requires triage recommendation to be accepted or overridden
    const pendingRecommendation = await prisma.aIRecommendation.findFirst({
      where: { incidentId, humanAction: 'PENDING' },
    });
    if (pendingRecommendation) {
      throw new BadRequestError(
        'AI triage recommendation is pending. Please accept or override the recommendation before dispatching resources.',
      );
    }

    // Prevent duplicate dispatch: resource cannot be dispatched to the same incident twice
    const existingAssignment = await prisma.dispatchAssignment.findFirst({
      where: {
        resourceId,
        incidentId,
        status: 'ACTIVE',
      },
    });
    if (existingAssignment) {
      throw new BadRequestError(
        `Resource '${resource.name}' is already assigned to this incident.`,
      );
    }

    const dispatchHospitalId = hospitalId ?? resource.hospitalId ?? undefined;
    if (resource.type === 'AMBULANCE' && !dispatchHospitalId) {
      throw new BadRequestError('Hospital selection is required when dispatching an ambulance.');
    }

    let resolvedHospitalId = dispatchHospitalId;
    if (!resolvedHospitalId) {
      const fallbackHospital = await prisma.hospital.findFirst({ select: { id: true } });
      if (!fallbackHospital) {
        throw new NotFoundError('No hospital is available for dispatch assignment.');
      }
      resolvedHospitalId = fallbackHospital.id;
    }

    const hospital = await prisma.hospital.findUnique({ where: { id: resolvedHospitalId } });
    if (!hospital) throw new NotFoundError('Hospital not found.');

    const assignment = await prisma.dispatchAssignment.create({
      data: {
        incidentId,
        resourceId,
        hospitalId: resolvedHospitalId,
        assignedById: userId,
        status: 'ACTIVE',
      },
      include: {
        incident: { select: { id: true, trackingNumber: true, status: true } },
        resource: { select: { id: true, name: true, callSign: true, type: true, status: true } },
        hospital: { select: { id: true, name: true } },
      },
    });

    // Update resource status — do NOT overwrite incident-level assignedResourceId
    // because multiple resources can be assigned to the same incident.
    // The DispatchAssignment table is the authoritative source for assignments.
    await prisma.emergencyResource.update({
      where: { id: resourceId },
      data: { status: 'DISPATCHED' },
    });

    // Update incident status to DISPATCHED if it's still TRIAGED
    // (lifecycle reconciliation will handle further status progression)
    if (incident.status === 'TRIAGED') {
      await prisma.emergencyIncident.update({
        where: { id: incidentId },
        data: { status: 'DISPATCHED' },
      });
    }

    await AuditService.log({
      userId,
      action: 'RESOURCE_DISPATCHED',
      entityType: 'DispatchAssignment',
      entityId: assignment.id,
      payloadAfter: { resourceId, incidentId, hospitalId: resolvedHospitalId },
      ipAddress,
    });

    // Initialize response simulation state for this resource type
    try {
      const simState = await ResponseSimulationService.getResponseState(incidentId);
      const resourceType = resource.type;
      if (!simState.responseState[resourceType]) {
        // Resource type not yet tracked — add it to required resources and initialize
        const requiredTypes: string[] = incident.requiredResources
          ? JSON.parse(incident.requiredResources)
          : [];
        if (!requiredTypes.includes(resourceType)) {
          requiredTypes.push(resourceType);
          await prisma.emergencyIncident.update({
            where: { id: incidentId },
            data: { requiredResources: JSON.stringify(requiredTypes) },
          });
        }
        await ResponseSimulationService.initializeResponse(incidentId);
      }
    } catch {
      // Simulation init failure is non-fatal — dispatch succeeded
    }

    // Initialize movement simulation for this resource
    try {
      const hospital = resolvedHospitalId
        ? await prisma.hospital.findUnique({ where: { id: resolvedHospitalId }, select: { latitude: true, longitude: true } })
        : null;
      await MovementService.initializeMovement(
        assignment.id,
        resource.type,
        resource.latitude,
        resource.longitude,
        incident.latitude,
        incident.longitude,
        hospital?.latitude,
        hospital?.longitude,
      );
    } catch {
      // Movement init failure is non-fatal — dispatch succeeded
    }

    const dispatcherUser = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await NotificationTrigger.onResourceDispatched({
      incidentId,
      trackingNumber: assignment.incident.trackingNumber,
      resourceName: assignment.resource.name,
      resourceCallSign: assignment.resource.callSign,
      dispatcherName: dispatcherUser?.name || 'Operator',
    });

    return assignment;
  }

  // ── Complete a dispatch ────────────────────────────────────────────────

  static async completeDispatch(
    assignmentId: string,
    userId: string,
    ipAddress?: string,
  ) {
    const assignment = await prisma.dispatchAssignment.findUnique({
      where: { id: assignmentId },
      include: { resource: true, incident: { select: { status: true } } },
    });

    if (!assignment) throw new NotFoundError('Dispatch assignment not found.');
    if (assignment.status !== 'ACTIVE') {
      throw new BadRequestError(`Dispatch is already ${assignment.status}.`);
    }

    const updated = await prisma.dispatchAssignment.update({
      where: { id: assignmentId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        movementPhase: 'IDLE',
      },
      include: {
        incident: { select: { id: true, trackingNumber: true } },
        resource: { select: { id: true, name: true } },
      },
    });

    // Release resource — syncResourceStatusFromAssignments checks for other active assignments
    try {
      await syncResourceStatusFromAssignments(assignment.resourceId);
    } catch {
      // Release failure is non-fatal
    }

    await AuditService.log({
      userId,
      action: 'DISPATCH_COMPLETED',
      entityType: 'DispatchAssignment',
      entityId: assignmentId,
      ipAddress,
    });

    return updated;
  }

  // ── Advance resource lifecycle ──────────────────────────────────────

  /**
   * Advance a dispatched resource through its lifecycle workflow.
   * Uses ResponseSimulationService to track per-resource-type state,
   * and updates DispatchAssignment timestamps accordingly.
   */
  static async advanceResourceLifecycle(
    assignmentId: string,
    userId: string,
    ipAddress?: string,
  ) {
    const assignment = await prisma.dispatchAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        resource: { select: { id: true, name: true, callSign: true, type: true, status: true } },
        incident: { select: { id: true, trackingNumber: true, status: true } },
      },
    });

    if (!assignment) throw new NotFoundError('Dispatch assignment not found.');
    if (assignment.status !== 'ACTIVE') {
      throw new BadRequestError(`Dispatch assignment is already ${assignment.status}.`);
    }

    // Terminal incident state: no lifecycle advancement allowed
    if (['RESOLVED', 'CANCELLED'].includes(assignment.incident.status)) {
      throw new BadRequestError(
        `Incident is ${assignment.incident.status}. Lifecycle advancement is not allowed.`,
      );
    }

    const resourceType = assignment.resource.type;
    const incidentId = assignment.incidentId;

    // Ensure simulation state is initialized for this resource type
    const incident = await prisma.emergencyIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundError('Incident not found.');

    const currentState: Record<string, { currentStatus: string; stepIndex: number }> = incident.responseState
      ? JSON.parse(incident.responseState)
      : {};

    if (!currentState[resourceType]) {
      // Resource type not yet tracked — add it and initialize response state
      const requiredTypes: string[] = incident.requiredResources
        ? JSON.parse(incident.requiredResources)
        : [];
      if (!requiredTypes.includes(resourceType)) {
        requiredTypes.push(resourceType);
        await prisma.emergencyIncident.update({
          where: { id: incidentId },
          data: { requiredResources: JSON.stringify(requiredTypes) },
        });
      }
      await ResponseSimulationService.initializeResponse(incidentId);
    }

    // Advance the resource through its lifecycle
    const result = await ResponseSimulationService.advanceResource(incidentId, resourceType);

    // Update DispatchAssignment timestamps based on new state
    const updateData: Record<string, unknown> = {};

    if (['ARRIVED', 'ON_SCENE'].includes(result.currentStatus) && !assignment.arrivedAt) {
      updateData.arrivedAt = new Date();
    }

    if (result.currentStatus === 'COMPLETED') {
      updateData.completedAt = new Date();
      updateData.status = 'COMPLETED';
    }

    if (Object.keys(updateData).length > 0) {
      await prisma.dispatchAssignment.update({
        where: { id: assignmentId },
        data: updateData,
      });
    }

    // Release resource back to AVAILABLE when lifecycle completes
    if (result.currentStatus === 'COMPLETED') {
      // syncResourceStatusFromAssignments handles the release check
      // and only sets AVAILABLE if no other active assignment exists
      try {
        await syncResourceStatusFromAssignments(assignment.resourceId);
      } catch {
        // Release failure is non-fatal
      }
      // Stop movement simulation
      await prisma.dispatchAssignment.update({
        where: { id: assignmentId },
        data: { movementPhase: 'IDLE' },
      }).catch(() => {});
    }

    // Handle movement phase transitions on lifecycle advance
    try {
      if (result.currentStatus === 'ARRIVED' || result.currentStatus === 'ON_SCENE') {
        // Resource arrived — stop movement at incident
        await prisma.dispatchAssignment.update({
          where: { id: assignmentId },
          data: {
            movementPhase: 'IDLE',
            progress: 1,
          },
        }).catch(() => {});
      }

      if (result.currentStatus === 'TRANSPORTING' && resourceType === 'AMBULANCE') {
        // Ambulance is now transporting patient to hospital
        const fullAssignment = await prisma.dispatchAssignment.findUnique({
          where: { id: assignmentId },
          select: { hospitalId: true, incidentId: true },
        });
        if (fullAssignment?.hospitalId) {
          const hospital = await prisma.hospital.findUnique({
            where: { id: fullAssignment.hospitalId },
            select: { latitude: true, longitude: true },
          });
          const inc = await prisma.emergencyIncident.findUnique({
            where: { id: fullAssignment.incidentId },
            select: { latitude: true, longitude: true },
          });
          if (hospital && inc) {
            await prisma.dispatchAssignment.update({
              where: { id: assignmentId },
              data: {
                originLat: inc.latitude,
                originLng: inc.longitude,
                destLat: hospital.latitude,
                destLng: hospital.longitude,
                currentLat: inc.latitude,
                currentLng: inc.longitude,
                movementPhase: 'TO_HOSPITAL',
                progress: 0,
                lastMovementAt: new Date(),
              },
            }).catch(() => {});
          }
        }
      }
    } catch {
      // Movement transition failure is non-fatal
    }

    // Reconcile incident status from resource lifecycle states.
    // advanceResource derives but does NOT persist the incident status,
    // preventing premature RESOLVED when one resource completes while
    // another is still active. We persist it here after the full advance.
    const previousIncidentStatus = assignment.incident.status;
    if (result.incidentStatus !== previousIncidentStatus) {
      await prisma.emergencyIncident.update({
        where: { id: incidentId },
        data: { status: result.incidentStatus },
      });

      await AuditService.log({
        userId,
        action: 'INCIDENT_STATUS_CHANGED',
        entityType: 'EmergencyIncident',
        entityId: incidentId,
        payloadBefore: { status: previousIncidentStatus },
        payloadAfter: { status: result.incidentStatus },
        ipAddress,
      });

      await NotificationTrigger.onStatusChanged({
        incidentId,
        trackingNumber: assignment.incident.trackingNumber,
        fromStatus: previousIncidentStatus,
        toStatus: result.incidentStatus,
        severity: 'INFO',
        operatorName: 'System (lifecycle)',
      });
    }

    // Sync resource status with lifecycle state
    // This ensures EmergencyResource.status reflects EN_ROUTE/ARRIVED etc.
    try {
      await syncResourceStatusFromAssignments(assignment.resourceId);
    } catch {
      // Status sync failure is non-fatal
    }

    // Audit log for lifecycle advancement
    await AuditService.log({
      userId,
      action: 'RESOURCE_LIFECYCLE_ADVANCED',
      entityType: 'DispatchAssignment',
      entityId: assignmentId,
      payloadBefore: { status: result.previousStatus },
      payloadAfter: {
        status: result.currentStatus,
        resourceType,
        resourceName: assignment.resource.name,
        resourceCallSign: assignment.resource.callSign,
        incidentId,
        trackingNumber: assignment.incident.trackingNumber,
        isComplete: result.isComplete,
      },
      ipAddress,
    });

    // Notification on key transitions
    if (result.isComplete) {
      await NotificationTrigger.onStatusChanged({
        incidentId,
        trackingNumber: assignment.incident.trackingNumber,
        fromStatus: result.previousStatus,
        toStatus: result.currentStatus,
        severity: 'INFO',
        operatorName: 'Dispatcher',
      });
    }

    return {
      assignment: {
        id: assignment.id,
        status: result.isComplete ? 'COMPLETED' : 'ACTIVE',
        resourceId: assignment.resourceId,
        incidentId,
      },
      lifecycle: result,
    };
  }

  // ── Get assigned resources with lifecycle state ─────────────────────

  static async getAssignedResourcesWithLifecycle(incidentId: string) {
    const assignments = await prisma.dispatchAssignment.findMany({
      where: { incidentId },
      include: {
        resource: { select: { id: true, name: true, callSign: true, type: true, status: true, latitude: true, longitude: true } },
        hospital: { select: { id: true, name: true, latitude: true, longitude: true } },
      },
      orderBy: { dispatchedAt: 'desc' },
    });

    // Get simulation state for lifecycle info
    let simulationState: Record<string, { currentStatus: string; stepIndex: number; totalSteps: number; currentStepLabel: string; nextActionLabel: string; isComplete: boolean; steps: { status: string; label: string; description: string }[] }> = {};
    try {
      const simResponse = await ResponseSimulationService.getResponseState(incidentId);
      simulationState = simResponse.responseState;
    } catch {
      // No simulation state — fine
    }

    return assignments.map((a) => ({
      ...a,
      lifecycle: simulationState[a.resource.type] || null,
    }));
  }
}
