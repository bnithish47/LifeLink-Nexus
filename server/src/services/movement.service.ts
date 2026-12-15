/**
 * ── Movement Simulation Service ────────────────────────────────────────────
 *
 * Simulates real-time movement of dispatched resources toward their
 * destinations. Each active DispatchAssignment with movement fields
 * has its position advanced based on elapsed time and simulated speed.
 *
 * This is a SIMULATION for academic/prototype purposes.
 * It does NOT use real emergency vehicle GPS data.
 *
 * Movement phases:
 *   TO_INCIDENT  — Resource traveling from origin to incident location
 *   TO_HOSPITAL  — Ambulance transporting patient to hospital (after pickup)
 *   IDLE         — Resource not in motion
 */

import { prisma } from '../repositories/prisma.client.js';

// ── Haversine (inline to avoid cross-boundary import) ────────────────────
const EARTH_RADIUS_KM = 6371;
function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

// ── Speed Configuration (simulated, km/h) ───────────────────────────────

const MOVEMENT_SPEEDS: Record<string, number> = {
  AMBULANCE: 30,
  POLICE: 25,
  FIRE_STATION: 22,
  HOSPITAL: 0,
  BLOOD_BANK: 0,
};

// Lifecycle statuses that mean the resource is actively moving toward the incident.
// DISPATCHED and ACCEPTED are STATIONARY — the resource has been assigned but hasn't
// started traveling yet. Only EN_ROUTE means actual movement is underway.
const EN_ROUTE_TO_INCIDENT = new Set(['EN_ROUTE']);

// Lifecycle statuses that mean ambulance is transporting to hospital
const TRANSPORTING_TO_HOSPITAL = new Set(['TRANSPORTING']);

// ── Movement State Interface ────────────────────────────────────────────

export interface ResourceMovementState {
  assignmentId: string;
  resourceId: string;
  resourceName: string;
  resourceType: string;
  callSign: string;
  currentLat: number;
  currentLng: number;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  movementPhase: string;
  progress: number;
  distanceRemaining: number;
  totalDistance: number;
  eta: number;
  lastMovementAt: string;
  lifecycleStatus: string;
  movementSpeed: number;
  moving: boolean;  // Authoritative flag: true ONLY when resource is actively moving
}

// ── Service ──────────────────────────────────────────────────────────────

export class MovementService {

  /**
   * Initialize movement state for a newly dispatched resource.
   */
  static async initializeMovement(
    assignmentId: string,
    resourceType: string,
    resourceLat: number,
    resourceLng: number,
    incidentLat: number,
    incidentLng: number,
    _hospitalLat?: number,
    _hospitalLng?: number,
  ): Promise<void> {
    const speed = MOVEMENT_SPEEDS[resourceType] || 25;

    await prisma.dispatchAssignment.update({
      where: { id: assignmentId },
      data: {
        originLat: resourceLat,
        originLng: resourceLng,
        destLat: incidentLat,
        destLng: incidentLng,
        currentLat: resourceLat,
        currentLng: resourceLng,
        movementPhase: 'IDLE',  // Starts IDLE; transitions to TO_INCIDENT when lifecycle = EN_ROUTE
        movementSpeed: speed,
        progress: 0,
        lastMovementAt: new Date(),
      },
    });
  }

  /**
   * Get current movement states for all active assignments of an incident.
   * Computes positions from the last known state + elapsed time.
   *
   * IMPORTANT: Returns empty for RESOLVED/CANCELLED incidents.
   * Only returns movement for resources in EN_ROUTE or TRANSPORTING lifecycle states.
   */
  static async getMovementStates(incidentId: string): Promise<ResourceMovementState[]> {
    // Terminal incident states: no movement should ever be active
    const incident = await prisma.emergencyIncident.findUnique({
      where: { id: incidentId },
      select: { status: true },
    });
    if (!incident || ['RESOLVED', 'CANCELLED'].includes(incident.status)) {
      return [];
    }

    const assignments = await prisma.dispatchAssignment.findMany({
      where: {
        incidentId,
        status: 'ACTIVE',
        currentLat: { not: null },
        currentLng: { not: null },
      },
      include: {
        resource: { select: { id: true, name: true, callSign: true, type: true } },
        hospital: { select: { id: true, name: true, latitude: true, longitude: true } },
        incident: { select: { latitude: true, longitude: true, responseState: true } },
      },
    });

    const states: ResourceMovementState[] = [];

    for (const a of assignments) {
      if (a.currentLat == null || a.currentLng == null) continue;
      if (a.originLat == null || a.originLng == null) continue;
      if (a.destLat == null || a.destLng == null) continue;

      const resourceType = a.resource.type;

      // Read lifecycle status from incident's responseState
      const responseState: Record<string, { currentStatus: string }> = a.incident.responseState
        ? JSON.parse(a.incident.responseState)
        : {};
      const lifecycleStatus = responseState[resourceType]?.currentStatus || 'UNKNOWN';

      // ── AUTHORITATIVE MOVEMENT GATE ──────────────────────────────
      // Only EN_ROUTE and TRANSPORTING are moving lifecycles.
      // For ALL other states (PENDING, DISPATCHED, ACCEPTED, ARRIVED,
      // PATIENT_PICKED_UP, terminal states, etc.) — do NOT return a movement entry.
      // This is the authoritative check that prevents movement display before EN_ROUTE.
      const shouldMoveToIncident = EN_ROUTE_TO_INCIDENT.has(lifecycleStatus);
      const shouldTransportToHospital = TRANSPORTING_TO_HOSPITAL.has(lifecycleStatus);
      const isMovingLifecycle = shouldMoveToIncident || shouldTransportToHospital;

      if (!isMovingLifecycle) {
        // Not a moving lifecycle — force IDLE in DB if needed, then skip entirely.
        // Do NOT push to states array. The frontend must never see this resource as moving.
        if (a.movementPhase && a.movementPhase !== 'IDLE') {
          await prisma.dispatchAssignment.update({
            where: { id: a.id },
            data: { movementPhase: 'IDLE' },
          });
        }
        continue;
      }

      // ── MOVEMENT PHASE TRANSITIONS ───────────────────────────────
      // From here on, lifecycle IS a moving state (EN_ROUTE or TRANSPORTING)

      // Phase transition: IDLE → TO_INCIDENT when lifecycle reaches EN_ROUTE
      if (shouldMoveToIncident && a.movementPhase !== 'TO_INCIDENT') {
        await prisma.dispatchAssignment.update({
          where: { id: a.id },
          data: {
            movementPhase: 'TO_INCIDENT',
            progress: 0,
            lastMovementAt: new Date(),
          },
        });
        a.movementPhase = 'TO_INCIDENT';
      }

      // Phase transition: TO_INCIDENT → TO_HOSPITAL
      if (shouldTransportToHospital && a.movementPhase !== 'TO_HOSPITAL' && a.hospital) {
        await prisma.dispatchAssignment.update({
          where: { id: a.id },
          data: {
            originLat: a.incident.latitude,
            originLng: a.incident.longitude,
            destLat: a.hospital.latitude,
            destLng: a.hospital.longitude,
            currentLat: a.incident.latitude,
            currentLng: a.incident.longitude,
            movementPhase: 'TO_HOSPITAL',
            progress: 0,
            lastMovementAt: new Date(),
          },
        });
        // Reload the assignment
        const updated = await prisma.dispatchAssignment.findUnique({
          where: { id: a.id },
          include: {
            resource: { select: { id: true, name: true, callSign: true, type: true } },
            hospital: { select: { id: true, name: true, latitude: true, longitude: true } },
            incident: { select: { latitude: true, longitude: true, responseState: true } },
          },
        });
        if (updated) {
          Object.assign(a, updated);
        }
      }

      // ── POSITION CALCULATION ──────────────────────────────────────
      const currentLat = a.currentLat!;
      const currentLng = a.currentLng!;
      const destLat = a.destLat!;
      const destLng = a.destLng!;
      const originLat = a.originLat!;
      const originLng = a.originLng!;
      const speed = a.movementSpeed || MOVEMENT_SPEEDS[resourceType] || 25;
      const isMoving = true; // We only reach this code when lifecycle IS a moving state

      // Total route distance (from current origin to destination)
      const totalRouteDistance = haversineDistance(originLat, originLng, destLat, destLng);
      let distanceRemaining = haversineDistance(currentLat, currentLng, destLat, destLng);
      let progress = a.progress || 0;
      let finalLat = currentLat;
      let finalLng = currentLng;

      if (isMoving && totalRouteDistance > 0) {
        const now = Date.now();
        const lastMs = a.lastMovementAt ? a.lastMovementAt.getTime() : now;
        const elapsedSeconds = (now - lastMs) / 1000;

        // Distance traveled since last update (in km)
        const distanceTraveled = (speed / 3600) * elapsedSeconds;

        // Current distance from origin
        const currentDistFromOrigin = haversineDistance(originLat, originLng, currentLat, currentLng);
        const newDistFromOrigin = Math.min(currentDistFromOrigin + distanceTraveled, totalRouteDistance);
        progress = newDistFromOrigin / totalRouteDistance;

        // Interpolate position along route
        finalLat = originLat + (destLat - originLat) * progress;
        finalLng = originLng + (destLng - originLng) * progress;
        distanceRemaining = haversineDistance(finalLat, finalLng, destLat, destLng);

        // Update database
        await prisma.dispatchAssignment.update({
          where: { id: a.id },
          data: {
            currentLat: finalLat,
            currentLng: finalLng,
            progress,
            lastMovementAt: new Date(),
          },
        });
      } else {
        // Not moving — use last known position
        progress = a.progress || 0;
      }

      const etaSeconds = (isMoving && speed > 0 && distanceRemaining > 0)
        ? (distanceRemaining / speed) * 3600
        : 0;

      states.push({
        assignmentId: a.id,
        resourceId: a.resource.id,
        resourceName: a.resource.name,
        resourceType,
        callSign: a.resource.callSign,
        currentLat: finalLat,
        currentLng: finalLng,
        originLat,
        originLng,
        destLat,
        destLng,
        movementPhase: a.movementPhase || 'TO_INCIDENT',
        progress,
        distanceRemaining,
        totalDistance: totalRouteDistance,
        eta: etaSeconds,
        lastMovementAt: (isMoving ? new Date() : a.lastMovementAt || new Date()).toISOString(),
        lifecycleStatus,
        movementSpeed: speed,
        moving: true, // Authoritative: only pushed when lifecycle = EN_ROUTE or TRANSPORTING
      });
    }

    return states;
  }

  /**
   * Advance all active movements for an incident.
   * Handles phase transitions and returns updated states.
   * Returns empty for terminal incident states.
   */
  static async advanceAllMovements(incidentId: string): Promise<ResourceMovementState[]> {
    // Terminal incident states: no movement advancement
    const incident = await prisma.emergencyIncident.findUnique({
      where: { id: incidentId },
      select: { status: true },
    });
    if (!incident || ['RESOLVED', 'CANCELLED'].includes(incident.status)) {
      return [];
    }

    // Handle phase transitions first
    const assignments = await prisma.dispatchAssignment.findMany({
      where: { incidentId, status: 'ACTIVE', currentLat: { not: null } },
      include: {
        resource: { select: { type: true } },
        incident: { select: { latitude: true, longitude: true, responseState: true } },
      },
    });

    for (const a of assignments) {
      const resourceType = a.resource.type;
      const responseState: Record<string, { currentStatus: string }> = a.incident.responseState
        ? JSON.parse(a.incident.responseState)
        : {};
      const lifecycleStatus = responseState[resourceType]?.currentStatus;
      if (!lifecycleStatus) continue;

      // Terminal lifecycle states: force IDLE, no movement
      if (['COMPLETED', 'HANDOFF_COMPLETE', 'INCIDENT_SECURED', 'INCIDENT_CONTAINED',
          'ARRIVED_AT_HOSPITAL', 'PATIENT_RECEIVED', 'DELIVERED'].includes(lifecycleStatus)) {
        if (a.movementPhase !== 'IDLE') {
          await prisma.dispatchAssignment.update({
            where: { id: a.id },
            data: { movementPhase: 'IDLE', progress: 1 },
          });
        }
        continue;
      }

      // EN_ROUTE → TO_INCIDENT phase (start movement)
      if (EN_ROUTE_TO_INCIDENT.has(lifecycleStatus) && a.movementPhase === 'IDLE') {
        await prisma.dispatchAssignment.update({
          where: { id: a.id },
          data: {
            movementPhase: 'TO_INCIDENT',
            progress: 0,
            lastMovementAt: new Date(),
          },
        });
      }

      // ARRIVED → IDLE (stop movement)
      if (lifecycleStatus === 'ARRIVED' && a.movementPhase !== 'IDLE') {
        await prisma.dispatchAssignment.update({
          where: { id: a.id },
          data: {
            movementPhase: 'IDLE',
            progress: 1,
            currentLat: a.destLat,
            currentLng: a.destLng,
          },
        });
      }

      // TRANSPORTING → TO_HOSPITAL phase
      if (TRANSPORTING_TO_HOSPITAL.has(lifecycleStatus) && a.movementPhase !== 'TO_HOSPITAL' && a.hospitalId) {
        const hospital = await prisma.hospital.findUnique({
          where: { id: a.hospitalId },
          select: { latitude: true, longitude: true },
        });
        if (hospital) {
          await prisma.dispatchAssignment.update({
            where: { id: a.id },
            data: {
              originLat: a.incident.latitude,
              originLng: a.incident.longitude,
              destLat: hospital.latitude,
              destLng: hospital.longitude,
              currentLat: a.incident.latitude,
              currentLng: a.incident.longitude,
              movementPhase: 'TO_HOSPITAL',
              progress: 0,
              lastMovementAt: new Date(),
            },
          });
        }
      }

      // COMPLETED → IDLE
      if (lifecycleStatus === 'COMPLETED') {
        await prisma.dispatchAssignment.update({
          where: { id: a.id },
          data: { movementPhase: 'IDLE' },
        });
      }
    }

    return this.getMovementStates(incidentId);
  }

  /**
   * Clean up movement data for completed/cancelled assignments.
   */
  static async cleanupMovementData(incidentId: string): Promise<void> {
    await prisma.dispatchAssignment.updateMany({
      where: {
        incidentId,
        status: 'COMPLETED',
        currentLat: { not: null },
      },
      data: {
        movementPhase: 'IDLE',
      },
    });
  }
}
