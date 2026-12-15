import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────

export interface ResourceState {
  currentStatus: string;
  stepIndex: number;
  totalSteps: number;
  currentStepLabel: string;
  nextActionLabel: string;
  isComplete: boolean;
  steps: { status: string; label: string; description: string }[];
}

export interface SimulationState {
  responseState: Record<string, ResourceState>;
  incidentStatus: string;
  requiredResources: string[];
}

export interface AdvanceResult {
  resourceType: string;
  previousStatus: string;
  currentStatus: string;
  stepIndex: number;
  totalSteps: number;
  actionLabel: string;
  event: {
    id: string;
    timestamp: string;
    action: string;
    description: string;
  };
  incidentStatus: string;
  isComplete: boolean;
}

export interface TimelineEvent {
  id: string;
  incidentId: string;
  resourceType: string;
  resourceName: string | null;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  description: string | null;
  timestamp: string;
}

// ── API Functions ─────────────────────────────────────────────────────

export async function getSimulationState(incidentId: string): Promise<SimulationState> {
  const res = await apiClient.get<{ data: SimulationState }>(`/simulation/${incidentId}/state`);
  return res.data;
}

export async function advanceResource(
  incidentId: string,
  resourceType: string,
): Promise<AdvanceResult> {
  const res = await apiClient.post<{ data: AdvanceResult }>(`/simulation/${incidentId}/advance`, { resourceType });
  return res.data;
}

export async function getSimulationTimeline(incidentId: string): Promise<TimelineEvent[]> {
  const res = await apiClient.get<{ data: { events: TimelineEvent[] } }>(`/simulation/${incidentId}/timeline`);
  return res.data.events;
}

export async function initializeSimulation(
  incidentId: string,
  requiredResources?: string[],
): Promise<void> {
  await apiClient.post(`/simulation/${incidentId}/initialize`, { requiredResources });
}

export interface DispatchAllResult {
  dispatched: Array<{
    resourceType: string;
    previousStatus: string;
    currentStatus: string;
    stepIndex: number;
    event: { id: string; timestamp: string; action: string; description: string };
  }>;
  incidentStatus: string;
}

export async function dispatchAllResources(
  incidentId: string,
): Promise<DispatchAllResult> {
  const res = await apiClient.post<{ data: DispatchAllResult }>(`/simulation/${incidentId}/dispatch-all`);
  return res.data;
}
