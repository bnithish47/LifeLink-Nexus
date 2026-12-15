import { apiClient, ApiError } from './client';

// ── Types ─────────────────────────────────────────────────────────────────

export type ResourceType = 'HOSPITAL' | 'AMBULANCE' | 'POLICE' | 'FIRE_STATION' | 'BLOOD_BANK';
// Resource status in EmergencyResource table
export type ResourceStatus = 'AVAILABLE' | 'DISPATCHED' | 'MAINTENANCE' | 'OFFLINE';
// Workflow states are managed in ResponseSimulationService and are per-incident, not global to resource

export interface Resource {
  id: string;
  name: string;
  callSign: string;
  type: ResourceType;
  status: ResourceStatus;
  latitude: number;
  longitude: number;
  address: string;
  phone: string | null;
  capabilities: string | null;
  hospitalId: string | null;
  hospital?: { id: string; name: string; address: string; phone?: string } | null;
  incidentsAssigned?: {
    id: string;
    trackingNumber: string;
    status: string;
    severity: string;
    incidentType: string;
    latitude?: number;
    longitude?: number;
    locationDescription?: string;
    chiefComplaint?: string;
  }[];
  dispatchAssignments?: DispatchAssignment[];
  createdAt: string;
  updatedAt: string;
}

export interface DispatchAssignment {
  id: string;
  status: string;
  dispatchedAt: string;
  arrivedAt: string | null;
  completedAt: string | null;
  incident?: { id: string; trackingNumber: string; severity?: string };
}

export interface DispatchPayload {
  resourceId: string;
  incidentId: string;
  hospitalId?: string;
}

export interface ResourceFilters {
  type?: string;
  status?: string;
  location?: string;
  capability?: string;
  search?: string;
}

// ── API Functions ─────────────────────────────────────────────────────────

export async function listResources(filters?: ResourceFilters): Promise<{
  resources: Resource[];
  count: number;
}> {
  const params = new URLSearchParams();
  if (filters?.type) params.set('type', filters.type);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.location) params.set('location', filters.location);
  if (filters?.capability) params.set('capability', filters.capability);
  if (filters?.search) params.set('search', filters.search);
  const qs = params.toString();
  return apiClient.get<{ resources: Resource[]; count: number }>(`/resources${qs ? `?${qs}` : ''}`);
}

export async function getResourceById(id: string): Promise<{ resource: Resource }> {
  return apiClient.get<{ resource: Resource }>(`/resources/${id}`);
}

export async function updateResourceStatus(
  id: string,
  status: string,
): Promise<{ resource: Resource }> {
  return apiClient.patch<{ resource: Resource }>(`/resources/${id}/status`, { status });
}

export async function dispatchResource(
  payload: DispatchPayload,
): Promise<{ assignment: DispatchAssignment }> {
  return apiClient.post<{ assignment: DispatchAssignment }>('/resources/dispatch', payload);
}

export async function completeDispatch(
  assignmentId: string,
): Promise<{ assignment: DispatchAssignment }> {
  return apiClient.post<{ assignment: DispatchAssignment }>('/resources/complete', { assignmentId });
}

// ── Resource Lifecycle ──────────────────────────────────────────────────

export interface LifecycleAdvanceResult {
  assignment: {
    id: string;
    status: string;
    resourceId: string;
    incidentId: string;
  };
  lifecycle: {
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
  };
}

export async function advanceResourceLifecycle(
  assignmentId: string,
): Promise<LifecycleAdvanceResult> {
  return apiClient.post<LifecycleAdvanceResult>('/resources/advance-lifecycle', { assignmentId });
}

export interface AssignedResourceWithLifecycle {
  id: string;
  incidentId: string;
  resourceId: string;
  hospitalId: string;
  assignedById: string;
  dispatchedAt: string;
  arrivedAt: string | null;
  completedAt: string | null;
  status: string;
  resource: {
    id: string;
    name: string;
    callSign: string;
    type: string;
    status: string;
    latitude: number;
    longitude: number;
  };
  hospital: { id: string; name: string; latitude?: number; longitude?: number } | null;
  lifecycle: {
    currentStatus: string;
    stepIndex: number;
    totalSteps: number;
    currentStepLabel: string;
    nextActionLabel: string;
    isComplete: boolean;
    steps: { status: string; label: string; description: string }[];
  } | null;
}

export async function getAssignedResourcesWithLifecycle(
  incidentId: string,
): Promise<{ assignments: AssignedResourceWithLifecycle[]; count: number }> {
  return apiClient.get<{ assignments: AssignedResourceWithLifecycle[]; count: number }>(
    `/resources/assigned/${incidentId}`
  );
}

// ── Movement Simulation ──────────────────────────────────────────────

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
  movementPhase: string; // TO_INCIDENT | TO_HOSPITAL
  progress: number;      // 0.0 to 1.0
  distanceRemaining: number; // km
  totalDistance: number;     // km
  eta: number;               // seconds
  lastMovementAt: string;
  lifecycleStatus: string;
  movementSpeed: number;     // km/h
  moving: boolean;           // Authoritative: true ONLY when actively moving
}

export async function getMovementStates(
  incidentId: string,
): Promise<{ movements: ResourceMovementState[]; count: number }> {
  return apiClient.get<{ movements: ResourceMovementState[]; count: number }>(
    `/resources/movement/${incidentId}`
  );
}

export async function advanceMovements(
  incidentId: string,
): Promise<{ movements: ResourceMovementState[]; count: number }> {
  return apiClient.post<{ movements: ResourceMovementState[]; count: number }>(
    `/resources/movement/${incidentId}/advance`
  );
}

export { ApiError };
