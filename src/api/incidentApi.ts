import { apiClient, ApiError } from './client';

// ── Types ─────────────────────────────────────────────────────────────────

export type IncidentType =
  | 'ROAD_ACCIDENT'
  | 'FIRE_EXPLOSION'
  | 'MEDICAL_EMERGENCY'
  | 'HAZMAT_SPILL'
  | 'STRUCTURAL_COLLAPSE';

export interface CreateIncidentPayload {
  incidentType: IncidentType;
  latitude: number;
  longitude: number;
  locationSource?: 'GPS' | 'manual' | 'demo';
  locationDescription: string;
  chiefComplaint: string;
  casualtyCount: number;
  unconsciousCount: number;
  hasFire: boolean;
  hasHazmat: boolean;
  hasTrauma: boolean;
  hasRoadBlockage: boolean;
  notes?: string;
}

export interface TriageInfo {
  triageScore: number;
  priority: string;
  severity: string;
  triageReasoning: string;
  recommendedResources: string[];
}

export interface Incident {
  id: string;
  trackingNumber: string;
  incidentType: IncidentType;
  latitude: number;
  longitude: number;
  locationSource: string;
  locationDescription: string;
  chiefComplaint: string;
  casualtyCount: number;
  unconsciousCount: number;
  hasFire: boolean;
  hasHazmat: boolean;
  hasTrauma: boolean;
  hasRoadBlockage: boolean;
  notes: string | null;
  status: string;
  priority: string;
  severity: string;
  triageScore: number;
  triageReasoning: string;
  recommendedResources: string;
  reportedTimestamp: string;
  assignedResource?: { id: string; name: string; type: string; status: string } | null;
  assignedHospital?: { id: string; name: string; address: string } | null;
}

export interface CreateIncidentResponse {
  incident: Incident;
  triage: TriageInfo;
}

// ── API Functions ─────────────────────────────────────────────────────────

export async function createIncident(
  payload: CreateIncidentPayload,
): Promise<CreateIncidentResponse> {
  return apiClient.post<CreateIncidentResponse>('/incidents', payload);
}

export async function getIncidentById(id: string): Promise<{ incident: Incident }> {
  return apiClient.get<{ incident: Incident }>(`/incidents/${id}`);
}

export async function listActiveIncidents(): Promise<{
  incidents: Incident[];
  count: number;
}> {
  return apiClient.get<{ incidents: Incident[]; count: number }>('/incidents/active');
}

export interface IncidentFilters {
  status?: string;
  incidentType?: string;
  severity?: string;
  priority?: string;
  search?: string;
}

export async function listIncidents(filters?: IncidentFilters): Promise<{
  incidents: Incident[];
  count: number;
}> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.incidentType) params.set('incidentType', filters.incidentType);
  if (filters?.severity) params.set('severity', filters.severity);
  if (filters?.priority) params.set('priority', filters.priority);
  if (filters?.search) params.set('search', filters.search);
  const qs = params.toString();
  return apiClient.get<{ incidents: Incident[]; count: number }>(`/incidents${qs ? `?${qs}` : ''}`);
}

export async function updateIncidentStatus(
  id: string,
  status: string,
): Promise<{ incident: Incident }> {
  return apiClient.patch<{ incident: Incident }>(`/incidents/${id}/status`, { status });
}

export { ApiError };
