import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────

export interface TimelineEvent {
  id: string;
  type: string;
  action: string;
  description: string;
  timestamp: string;
  actor: string;
  actorRole?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  user?: { id: string; name: string; role: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  payloadBefore: string | null;
  payloadAfter: string | null;
  ipAddress: string | null;
  createdAt: string;
}

// ── API Functions ─────────────────────────────────────────────────────────

export async function getIncidentTimeline(incidentId: string): Promise<{
  timeline: TimelineEvent[];
  count: number;
}> {
  return apiClient.get<{ timeline: TimelineEvent[]; count: number }>(
    `/audit/incident/${incidentId}`
  );
}

export async function listAuditLogs(filters?: {
  entityType?: string;
  entityId?: string;
  action?: string;
  userId?: string;
}): Promise<{ logs: AuditLogEntry[]; count: number }> {
  const params = new URLSearchParams();
  if (filters?.entityType) params.set('entityType', filters.entityType);
  if (filters?.entityId) params.set('entityId', filters.entityId);
  if (filters?.action) params.set('action', filters.action);
  if (filters?.userId) params.set('userId', filters.userId);
  const qs = params.toString();
  return apiClient.get<{ logs: AuditLogEntry[]; count: number }>(
    `/audit/logs${qs ? `?${qs}` : ''}`
  );
}
