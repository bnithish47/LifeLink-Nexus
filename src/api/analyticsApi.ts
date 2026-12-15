import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────

export interface AnalyticsKPIs {
  totalIncidents: number;
  activeIncidents: number;
  criticalIncidents: number;
  resolvedIncidents: number;
  cancelledIncidents: number;
  avgResponseTimeMinutes: number | null;
  avgDispatchTimeMinutes: number | null;
  avgResolutionTimeMinutes: number | null;
  avgTriageScore: number;
  resolutionRate: number;
  totalCasualties: number;
  totalUnconscious: number;
  resourcesDispatched: number;
  totalResources: number;
  resourceUtilizationPct: number;
}

export interface DistributionItem {
  label: string;
  count: number;
  color?: string;
}

export interface TimelineItem {
  date: string;
  count: number;
}

export interface LocationHotspot {
  location: string;
  count: number;
  avgSeverity: string;
}

export interface ResourceUtilizationItem {
  type: string;
  available: number;
  dispatched: number;
  total: number;
}

export interface HospitalMetrics {
  totalHospitals: number;
  activeHospitals: number;
  totalBeds: number;
  availableBeds: number;
  totalIcuBeds: number;
  availableIcuBeds: number;
  avgTraumaLevel: number | null;
}

export interface ResponsePerformance {
  avgMinutes: number | null;
  fastestMinutes: number | null;
  slowestMinutes: number | null;
  withinTarget: number;
  outsideTarget: number;
  targetMinutes: number;
}

export interface RecentIncident {
  id: string;
  trackingNumber: string;
  incidentType: string;
  severity: string;
  status: string;
  triageScore: number;
  locationDescription: string;
  reportedTimestamp: string;
}

export interface AnalyticsData {
  kpis: AnalyticsKPIs;
  severityDistribution: DistributionItem[];
  typeDistribution: DistributionItem[];
  statusDistribution: DistributionItem[];
  priorityDistribution: DistributionItem[];
  timelineOverTime: TimelineItem[];
  locationHotspots: LocationHotspot[];
  resourceUtilization: ResourceUtilizationItem[];
  hospitalMetrics: HospitalMetrics;
  responsePerformance: ResponsePerformance;
  recentIncidents: RecentIncident[];
}

export interface AnalyticsFilters {
  dateFrom?: string;
  dateTo?: string;
  incidentType?: string;
  severity?: string;
  status?: string;
  priority?: string;
}

// ── API Functions ─────────────────────────────────────────────────────────

export async function getAnalytics(filters?: AnalyticsFilters): Promise<AnalyticsData> {
  const params = new URLSearchParams();
  if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) params.set('dateTo', filters.dateTo);
  if (filters?.incidentType) params.set('incidentType', filters.incidentType);
  if (filters?.severity) params.set('severity', filters.severity);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.priority) params.set('priority', filters.priority);
  const qs = params.toString();
  return apiClient.get<AnalyticsData>(`/analytics${qs ? `?${qs}` : ''}`);
}
