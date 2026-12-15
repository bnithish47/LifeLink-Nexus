import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────

export interface RecommendationFactor {
  name: string;
  weight: number;
  description: string;
  direction: 'increase' | 'decrease' | 'neutral';
}

export interface TriageRecommendation {
  id: string;
  incidentId: string;
  recommendedSeverity: string;
  recommendedPriority: string;
  recommendedResources: string[];
  confidenceScore: number;
  reasoningSummary: string;
  riskFactors: string[];
  factors: RecommendationFactor[];
  humanAction?: string;
  createdAt: string;
}

export interface RecommendationHistoryEntry {
  id: string;
  incidentId: string;
  recommendedEsiLevel: number;
  confidenceScore: number;
  reasoningSummary: string;
  riskFactors: string[];
  humanAction: string;
  overrideReason: string | null;
  reviewer?: { id: string; name: string; role: string } | null;
  createdAt: string;
}

export interface AcceptResponse {
  id: string;
  humanAction: string;
  recommendedPriority: string;
  recommendedSeverity: string;
}

export interface OverrideResponse {
  id: string;
  humanAction: string;
  overridePriority: string;
  overrideSeverity: string;
  overrideReason: string;
}

// ── API Functions ─────────────────────────────────────────────────────────

export async function generateRecommendation(incidentId: string): Promise<TriageRecommendation> {
  const result = await apiClient.post<{ recommendation: TriageRecommendation }>(
    `/ai-triage/${incidentId}/generate`
  );
  return result.recommendation;
}

export async function getRecommendation(incidentId: string): Promise<TriageRecommendation | null> {
  const result = await apiClient.get<{ recommendation: TriageRecommendation | null }>(
    `/ai-triage/${incidentId}`
  );
  return result.recommendation;
}

export async function getRecommendationHistory(incidentId: string): Promise<RecommendationHistoryEntry[]> {
  const result = await apiClient.get<{ history: RecommendationHistoryEntry[]; count: number }>(
    `/ai-triage/${incidentId}/history`
  );
  return result.history;
}

export async function acceptRecommendation(recommendationId: string): Promise<AcceptResponse> {
  const result = await apiClient.post<{ data: AcceptResponse }>(
    `/ai-triage/${recommendationId}/accept`
  );
  return result.data || (result as unknown as { data: AcceptResponse }).data || result as unknown as AcceptResponse;
}

export async function overrideRecommendation(
  recommendationId: string,
  data: { severity: string; priority: string; overrideReason: string }
): Promise<OverrideResponse> {
  const result = await apiClient.post<OverrideResponse>(
    `/ai-triage/${recommendationId}/override`,
    data
  );
  return result;
}
