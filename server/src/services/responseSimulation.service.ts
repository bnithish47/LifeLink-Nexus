/**
 * ── Response Simulation Service ──────────────────────────────────────────
 *
 * Complete end-to-end emergency response simulation.
 *
 * Ambulance:    PENDING → DISPATCHED → ACCEPTED → EN_ROUTE → ARRIVED → PATIENT_PICKED_UP → TRANSPORTING → ARRIVED_AT_HOSPITAL → HANDOFF_COMPLETE → COMPLETED
 * Hospital:     PENDING → ALERTED → BED_RESERVED → PATIENT_EXPECTED → PATIENT_RECEIVED → HANDOFF_COMPLETE → COMPLETED
 * Police:       PENDING → DISPATCHED → ACCEPTED → EN_ROUTE → ARRIVED → ON_SCENE → INCIDENT_SECURED → COMPLETED
 * Fire Station: PENDING → DISPATCHED → ACCEPTED → EN_ROUTE → ARRIVED → ACTIVE → INCIDENT_CONTAINED → COMPLETED
 * Blood Bank:   PENDING → REQUESTED → AVAILABILITY_CHECKED → BLOOD_RESERVED → READY_FOR_DISPATCH → DELIVERED → COMPLETED
 */

import { prisma } from '../repositories/prisma.client.js';
import { NotFoundError, BadRequestError } from '../utils/errors.js';

// ── Workflow Definitions ────────────────────────────────────────────────

export interface WorkflowStep {
  status: string;
  label: string;
  description: string;
  actionLabel: string;
}

const AMBULANCE_STEPS: WorkflowStep[] = [
  { status: 'DISPATCHED',          label: 'Dispatched',          description: 'Ambulance unit dispatched to incident',              actionLabel: 'Accept Dispatch' },
  { status: 'ACCEPTED',            label: 'Accepted',            description: 'Ambulance crew accepted the dispatch',               actionLabel: 'Start Response' },
  { status: 'EN_ROUTE',            label: 'En Route',            description: 'Ambulance is traveling to incident location',        actionLabel: 'Mark Arrived' },
  { status: 'ARRIVED',             label: 'Arrived',             description: 'Ambulance arrived at incident location',             actionLabel: 'Patient Picked Up' },
  { status: 'PATIENT_PICKED_UP',   label: 'Patient Picked Up',   description: 'Patient assessed and loaded into ambulance',         actionLabel: 'Start Transport' },
  { status: 'TRANSPORTING',        label: 'Transporting',        description: 'Patient being transported to hospital',              actionLabel: 'Arrived at Hospital' },
  { status: 'ARRIVED_AT_HOSPITAL', label: 'Arrived at Hospital', description: 'Ambulance arrived at designated hospital',           actionLabel: 'Complete Handoff' },
  { status: 'HANDOFF_COMPLETE',    label: 'Handoff Complete',    description: 'Patient handed over to hospital emergency team',     actionLabel: 'Complete' },
  { status: 'COMPLETED',           label: 'Completed',           description: 'Ambulance mission completed',                        actionLabel: '' },
];

const HOSPITAL_STEPS: WorkflowStep[] = [
  { status: 'ALERTED',             label: 'Alerted',              description: 'Hospital emergency department notified',            actionLabel: 'Reserve Bed' },
  { status: 'BED_RESERVED',        label: 'Bed Reserved',         description: 'Trauma bay and bed reserved for incoming patient',   actionLabel: 'Set Patient Expected' },
  { status: 'PATIENT_EXPECTED',    label: 'Patient Expected',     description: 'Medical team preparing for incoming patient',       actionLabel: 'Patient Received' },
  { status: 'PATIENT_RECEIVED',    label: 'Patient Received',     description: 'Patient received and transferred to care',          actionLabel: 'Complete Handoff' },
  { status: 'HANDOFF_COMPLETE',    label: 'Handoff Complete',     description: 'Patient handoff from ambulance complete',           actionLabel: 'Complete' },
  { status: 'COMPLETED',           label: 'Completed',            description: 'Hospital coordination complete',                    actionLabel: '' },
];

const POLICE_STEPS: WorkflowStep[] = [
  { status: 'DISPATCHED',         label: 'Dispatched',         description: 'Police unit dispatched to incident',                actionLabel: 'Accept Dispatch' },
  { status: 'ACCEPTED',           label: 'Accepted',           description: 'Patrol unit accepted the dispatch',                actionLabel: 'Start Response' },
  { status: 'EN_ROUTE',           label: 'En Route',           description: 'Unit is traveling to incident location',           actionLabel: 'Mark Arrived' },
  { status: 'ARRIVED',            label: 'Arrived',            description: 'Police unit arrived at scene',                     actionLabel: 'Start On-Scene Ops' },
  { status: 'ON_SCENE',           label: 'On Scene',           description: 'Officers conducting on-scene operations',          actionLabel: 'Secure Incident' },
  { status: 'INCIDENT_SECURED',   label: 'Incident Secured',   description: 'Scene secured, area cordoned off',                 actionLabel: 'Complete' },
  { status: 'COMPLETED',          label: 'Completed',          description: 'Police response complete',                         actionLabel: '' },
];

const FIRE_STATION_STEPS: WorkflowStep[] = [
  { status: 'DISPATCHED',         label: 'Dispatched',         description: 'Fire unit dispatched to incident',                 actionLabel: 'Accept Dispatch' },
  { status: 'ACCEPTED',           label: 'Accepted',           description: 'Fire crew accepted the emergency call',            actionLabel: 'Start Response' },
  { status: 'EN_ROUTE',           label: 'En Route',           description: 'Fire unit is responding to scene',                 actionLabel: 'Mark Arrived' },
  { status: 'ARRIVED',            label: 'Arrived',            description: 'Fire unit arrived at incident location',           actionLabel: 'Start Operations' },
  { status: 'ACTIVE',             label: 'Active',             description: 'Fire crew conducting rescue/suppression ops',       actionLabel: 'Contain Incident' },
  { status: 'INCIDENT_CONTAINED', label: 'Incident Contained', description: 'Fire/rescue incident contained and controlled',     actionLabel: 'Complete' },
  { status: 'COMPLETED',          label: 'Completed',          description: 'Fire response complete',                           actionLabel: '' },
];

const BLOOD_BANK_STEPS: WorkflowStep[] = [
  { status: 'REQUESTED',              label: 'Blood Requested',        description: 'Blood request submitted to blood bank',           actionLabel: 'Check Availability' },
  { status: 'AVAILABILITY_CHECKED',   label: 'Availability Checked',   description: 'Blood bank confirmed availability of blood type', actionLabel: 'Reserve Blood' },
  { status: 'BLOOD_RESERVED',         label: 'Blood Reserved',         description: 'Required blood units reserved and packed',        actionLabel: 'Ready for Dispatch' },
  { status: 'READY_FOR_DISPATCH',     label: 'Ready for Dispatch',     description: 'Blood units packed and ready for transport',      actionLabel: 'Mark Delivered' },
  { status: 'DELIVERED',              label: 'Delivered',              description: 'Blood units delivered to hospital/scene',         actionLabel: 'Complete' },
  { status: 'COMPLETED',              label: 'Completed',              description: 'Blood bank coordination complete',                actionLabel: '' },
];

const WORKFLOW_STEPS: Record<string, WorkflowStep[]> = {
  AMBULANCE: AMBULANCE_STEPS,
  HOSPITAL: HOSPITAL_STEPS,
  POLICE: POLICE_STEPS,
  FIRE_STATION: FIRE_STATION_STEPS,
  BLOOD_BANK: BLOOD_BANK_STEPS,
};

// ── Service ─────────────────────────────────────────────────────────────

export class ResponseSimulationService {
  /**
   * Initialize response state for an incident.
   * All resources start at PENDING (stepIndex: -1).
   */
  static async initializeResponse(incidentId: string) {
    const incident = await prisma.emergencyIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundError('Incident not found.');

    const currentState: Record<string, { currentStatus: string; stepIndex: number }> = incident.responseState
      ? JSON.parse(incident.responseState)
      : {};

    const requiredTypes: string[] = incident.requiredResources
      ? JSON.parse(incident.requiredResources)
      : ['AMBULANCE', 'HOSPITAL'];

    for (const resourceType of requiredTypes) {
      if (!currentState[resourceType]) {
        currentState[resourceType] = { currentStatus: 'PENDING', stepIndex: -1 };
      }
    }

    await prisma.emergencyIncident.update({
      where: { id: incidentId },
      data: { responseState: JSON.stringify(currentState) },
    });

    return currentState;
  }

  /**
   * Advance a resource to its next step.
   */
  static async advanceResource(incidentId: string, resourceType: string) {
    const incident = await prisma.emergencyIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundError('Incident not found.');

    const steps = WORKFLOW_STEPS[resourceType];
    if (!steps) throw new BadRequestError(`Unknown resource type: ${resourceType}`);

    const currentState: Record<string, { currentStatus: string; stepIndex: number }> = incident.responseState
      ? JSON.parse(incident.responseState)
      : {};

    const resourceState = currentState[resourceType];
    if (!resourceState) {
      throw new BadRequestError(`Resource ${resourceType} is not tracked for this incident.`);
    }

    const nextStepIndex = resourceState.stepIndex + 1;
    if (nextStepIndex >= steps.length) {
      throw new BadRequestError(`${resourceType} has already completed its workflow.`);
    }

    const prevStatus = resourceState.currentStatus;
    const nextStep = steps[nextStepIndex];

    currentState[resourceType] = {
      currentStatus: nextStep.status,
      stepIndex: nextStepIndex,
    };

    const event = await prisma.responseEvent.create({
      data: {
        incidentId,
        resourceType,
        resourceName: null,
        action: nextStep.label,
        fromStatus: prevStatus,
        toStatus: nextStep.status,
        description: nextStep.description,
      },
    });

    // Derive but do NOT persist incident status here.
    // The caller (advanceResourceLifecycle) is responsible for persisting
    // the derived incident status AFTER the full resource lifecycle advance
    // completes, preventing premature RESOLVED when one resource completes
    // while another is still active.
    const newIncidentStatus = this.deriveIncidentStatus(currentState);
    await prisma.emergencyIncident.update({
      where: { id: incidentId },
      data: { responseState: JSON.stringify(currentState) },
    });

    return {
      resourceType,
      previousStatus: prevStatus,
      currentStatus: nextStep.status,
      stepIndex: nextStepIndex,
      totalSteps: steps.length,
      actionLabel: nextStep.actionLabel,
      event,
      incidentStatus: newIncidentStatus,
      isComplete: nextStepIndex >= steps.length - 1,
    };
  }

  /**
   * Dispatch all PENDING resources for an incident.
   */
  static async dispatchAll(incidentId: string) {
    const incident = await prisma.emergencyIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundError('Incident not found.');

    const currentState: Record<string, { currentStatus: string; stepIndex: number }> = incident.responseState
      ? JSON.parse(incident.responseState)
      : {};

    const results: Array<{
      resourceType: string;
      previousStatus: string;
      currentStatus: string;
      stepIndex: number;
      event: { id: string; timestamp: Date; action: string; description: string };
    }> = [];

    for (const [resourceType, state] of Object.entries(currentState)) {
      if (state.currentStatus !== 'PENDING') continue;

      const steps = WORKFLOW_STEPS[resourceType];
      if (!steps || steps.length === 0) continue;

      const firstStep = steps[0];
      currentState[resourceType] = { currentStatus: firstStep.status, stepIndex: 0 };

      const event = await prisma.responseEvent.create({
        data: {
          incidentId, resourceType, resourceName: null,
          action: firstStep.label, fromStatus: 'PENDING', toStatus: firstStep.status,
          description: firstStep.description,
        },
      });

      results.push({
        resourceType, previousStatus: 'PENDING', currentStatus: firstStep.status, stepIndex: 0,
        event: { id: event.id, timestamp: event.timestamp, action: firstStep.label, description: firstStep.description },
      });
    }

    if (results.length === 0) {
      throw new BadRequestError('No pending resources to dispatch.');
    }

    const newIncidentStatus = this.deriveIncidentStatus(currentState);
    await prisma.emergencyIncident.update({
      where: { id: incidentId },
      data: { responseState: JSON.stringify(currentState), status: newIncidentStatus },
    });

    return { dispatched: results, incidentStatus: newIncidentStatus };
  }

  /**
   * Get the current response state for an incident.
   */
  static async getResponseState(incidentId: string) {
    const incident = await prisma.emergencyIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundError('Incident not found.');

    const responseState: Record<string, { currentStatus: string; stepIndex: number }> = incident.responseState
      ? JSON.parse(incident.responseState)
      : {};

    const enriched: Record<string, {
      currentStatus: string;
      stepIndex: number;
      totalSteps: number;
      currentStepLabel: string;
      nextActionLabel: string;
      isComplete: boolean;
      steps: { status: string; label: string; description: string }[];
    }> = {};

    for (const [resourceType, state] of Object.entries(responseState)) {
      const steps = WORKFLOW_STEPS[resourceType] || [];

      if (state.stepIndex === -1) {
        const displayName = resourceType === 'HOSPITAL' ? 'Hospital' : resourceType === 'FIRE_STATION' ? 'Fire Unit' : resourceType === 'AMBULANCE' ? 'Ambulance' : resourceType === 'POLICE' ? 'Police Unit' : resourceType === 'BLOOD_BANK' ? 'Blood Bank' : 'Resource';
        enriched[resourceType] = {
          currentStatus: 'PENDING', stepIndex: -1, totalSteps: steps.length,
          currentStepLabel: 'Pending',
          nextActionLabel: steps.length > 0 ? `Dispatch ${displayName}` : '',
          isComplete: false,
          steps: steps.map((s) => ({ status: s.status, label: s.label, description: s.description })),
        };
      } else {
        const currentStep = steps[state.stepIndex];
        const nextStep = steps[state.stepIndex + 1];
        enriched[resourceType] = {
          currentStatus: state.currentStatus, stepIndex: state.stepIndex, totalSteps: steps.length,
          currentStepLabel: currentStep?.label || state.currentStatus,
          nextActionLabel: nextStep?.actionLabel || '',
          isComplete: state.stepIndex >= steps.length - 1,
          steps: steps.map((s) => ({ status: s.status, label: s.label, description: s.description })),
        };
      }
    }

    return {
      responseState: enriched,
      incidentStatus: incident.status,
      requiredResources: incident.requiredResources ? JSON.parse(incident.requiredResources) : [],
    };
  }

  /**
   * Get the timeline events for an incident.
   */
  static async getTimeline(incidentId: string) {
    return prisma.responseEvent.findMany({
      where: { incidentId },
      orderBy: { timestamp: 'asc' },
    });
  }

  /**
   * Derive the overall incident status from resource states.
   *
   * Maps resource lifecycle stages to valid incident statuses:
   *   TRIAGED → DISPATCHED → EN_ROUTE → ARRIVED → RESOLVED
   *
   * Uses the most advanced status among all tracked resources.
   */
  static deriveIncidentStatus(
    responseState: Record<string, { currentStatus: string; stepIndex: number }>,
  ): string {
    const statuses = Object.values(responseState).map((r) => r.currentStatus);

    const hasStatus = (...s: string[]) => statuses.some((st) => s.includes(st));

    // All completed → RESOLVED
    if (statuses.every((s) => s === 'COMPLETED')) return 'RESOLVED';

    // Any resource in late-stage operations (on scene, active, transporting, etc.)
    // or has reached a terminal/handoff state → ARRIVED
    if (hasStatus(
      'ON_SCENE', 'ACTIVE', 'PATIENT_PICKED_UP', 'TRANSPORTING',
      'ARRIVED_AT_HOSPITAL', 'HANDOFF_COMPLETE', 'INCIDENT_SECURED',
      'INCIDENT_CONTAINED', 'PATIENT_EXPECTED', 'PATIENT_RECEIVED',
      'BLOOD_RESERVED', 'READY_FOR_DISPATCH', 'DELIVERED',
    )) {
      return 'ARRIVED';
    }

    // Any resource arrived at scene → ARRIVED
    if (hasStatus('ARRIVED')) return 'ARRIVED';

    // Any resource en route → EN_ROUTE
    if (hasStatus('EN_ROUTE')) return 'EN_ROUTE';

    // Any pending/dispatched/accepted/alerted/requested → DISPATCHED
    if (hasStatus('PENDING', 'DISPATCHED', 'ACCEPTED', 'ALERTED', 'REQUESTED', 'AVAILABILITY_CHECKED')) {
      return 'DISPATCHED';
    }

    return 'TRIAGED';
  }
}
