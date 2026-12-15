import { prisma } from '../repositories/prisma.client.js';

export interface AnalyticsFilters {
  dateFrom?: string;
  dateTo?: string;
  incidentType?: string;
  severity?: string;
  status?: string;
  priority?: string;
}

export interface AnalyticsResponse {
  kpis: {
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
  };
  severityDistribution: { label: string; count: number; color: string }[];
  typeDistribution: { label: string; count: number; color: string }[];
  statusDistribution: { label: string; count: number }[];
  priorityDistribution: { label: string; count: number }[];
  timelineOverTime: { date: string; count: number; type?: string }[];
  locationHotspots: { location: string; count: number; avgSeverity: string }[];
  resourceUtilization: { type: string; available: number; dispatched: number; total: number }[];
  hospitalMetrics: {
    totalHospitals: number;
    activeHospitals: number;
    totalBeds: number;
    availableBeds: number;
    totalIcuBeds: number;
    availableIcuBeds: number;
    avgTraumaLevel: number | null;
  };
  responsePerformance: {
    avgMinutes: number | null;
    fastestMinutes: number | null;
    slowestMinutes: number | null;
    withinTarget: number;
    outsideTarget: number;
    targetMinutes: number;
  };
  recentIncidents: {
    id: string;
    trackingNumber: string;
    incidentType: string;
    severity: string;
    status: string;
    triageScore: number;
    locationDescription: string;
    reportedTimestamp: string;
  }[];
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f59e0b',
  MEDIUM: '#3b82f6',
  LOW: '#22c55e',
};

const TYPE_LABELS: Record<string, string> = {
  ROAD_ACCIDENT: 'Road Accident',
  FIRE_EXPLOSION: 'Fire / Explosion',
  MEDICAL_EMERGENCY: 'Medical Emergency',
  HAZMAT_SPILL: 'Hazmat Spill',
  STRUCTURAL_COLLAPSE: 'Structural Collapse',
};

const TYPE_COLORS: Record<string, string> = {
  ROAD_ACCIDENT: '#f59e0b',
  FIRE_EXPLOSION: '#ef4444',
  MEDICAL_EMERGENCY: '#3b82f6',
  HAZMAT_SPILL: '#a855f7',
  STRUCTURAL_COLLAPSE: '#64748b',
};

export class AnalyticsService {
  static async getAnalytics(filters: AnalyticsFilters = {}): Promise<AnalyticsResponse> {
    // Build where clause for incidents
    const where: Record<string, unknown> = {};

    if (filters.incidentType) where.incidentType = filters.incidentType;
    if (filters.severity) where.severity = filters.severity;
    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;

    if (filters.dateFrom || filters.dateTo) {
      const dateFilter: Record<string, Date> = {};
      if (filters.dateFrom) dateFilter.gte = new Date(filters.dateFrom);
      if (filters.dateTo) {
        const to = new Date(filters.dateTo);
        to.setHours(23, 59, 59, 999);
        dateFilter.lte = to;
      }
      where.reportedTimestamp = dateFilter;
    }

    // Fetch all matching incidents
    const incidents = await prisma.emergencyIncident.findMany({
      where,
      include: {
        dispatchAssignments: {
          select: {
            dispatchedAt: true,
            arrivedAt: true,
            completedAt: true,
            status: true,
          },
        },
      },
      orderBy: { reportedTimestamp: 'desc' },
    });

    // Fetch all resources
    const resources = await prisma.emergencyResource.findMany({
      select: {
        id: true,
        type: true,
        status: true,
      },
    });

    // ── KPIs ────────────────────────────────────────────────────────────

    const totalIncidents = incidents.length;
    const activeIncidents = incidents.filter(
      (i) => !['RESOLVED', 'CANCELLED'].includes(i.status)
    ).length;
    const criticalIncidents = incidents.filter((i) => i.severity === 'CRITICAL').length;
    const resolvedIncidents = incidents.filter((i) => i.status === 'RESOLVED').length;
    const cancelledIncidents = incidents.filter((i) => i.status === 'CANCELLED').length;
    const totalCasualties = incidents.reduce((sum, i) => sum + i.casualtyCount, 0);
    const totalUnconscious = incidents.reduce((sum, i) => sum + i.unconsciousCount, 0);

    const avgTriageScore = totalIncidents > 0
      ? Math.round(incidents.reduce((sum, i) => sum + i.triageScore, 0) / totalIncidents)
      : 0;

    const resolutionRate = totalIncidents > 0
      ? Math.round((resolvedIncidents / totalIncidents) * 100)
      : 0;

    // ── Response Time Calculation ──────────────────────────────────────
    // Response Time: dispatch → arrived (resource arrival at scene)

    const responseTimes: number[] = [];
    for (const incident of incidents) {
      const activeAssignment = incident.dispatchAssignments.find(
        (a) => a.arrivedAt && a.dispatchedAt
      );
      if (activeAssignment && activeAssignment.arrivedAt && activeAssignment.dispatchedAt) {
        const diff = activeAssignment.arrivedAt.getTime() - activeAssignment.dispatchedAt.getTime();
        responseTimes.push(diff / 60000); // Convert to minutes
      }
    }

    const avgResponseTimeMinutes = responseTimes.length > 0
      ? Math.round((responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) * 10) / 10
      : null;
    const fastestMinutes = responseTimes.length > 0
      ? Math.round(Math.min(...responseTimes) * 10) / 10
      : null;
    const slowestMinutes = responseTimes.length > 0
      ? Math.round(Math.max(...responseTimes) * 10) / 10
      : null;

    const TARGET_RESPONSE_MINUTES = 8;
    const withinTarget = responseTimes.filter((t) => t <= TARGET_RESPONSE_MINUTES).length;
    const outsideTarget = responseTimes.length - withinTarget;

    // ── Dispatch Time Calculation ─────────────────────────────────────
    // Dispatch Time: incident created → first valid dispatch

    const dispatchTimes: number[] = [];
    for (const incident of incidents) {
      if (incident.dispatchAssignments.length > 0) {
        // Find the earliest dispatchedAt for this incident
        const earliestDispatch = incident.dispatchAssignments
          .filter(a => a.dispatchedAt)
          .sort((a, b) => (a.dispatchedAt?.getTime() || 0) - (b.dispatchedAt?.getTime() || 0))[0];
        
        if (earliestDispatch?.dispatchedAt) {
          const diff = earliestDispatch.dispatchedAt.getTime() - incident.reportedTimestamp.getTime();
          if (diff >= 0) {
            dispatchTimes.push(diff / 60000); // Convert to minutes
          }
        }
      }
    }

    const avgDispatchTimeMinutes = dispatchTimes.length > 0
      ? Math.round((dispatchTimes.reduce((a, b) => a + b, 0) / dispatchTimes.length) * 10) / 10
      : null;

    // ── Resolution Time Calculation ────────────────────────────────────
    // Resolution Time: incident created → resolved

    const resolutionTimes: number[] = [];
    for (const incident of incidents) {
      if (incident.status === 'RESOLVED') {
        // Use completedAt from the assignment or now as approximation
        const completedAssignment = incident.dispatchAssignments.find(a => a.completedAt);
        if (completedAssignment?.completedAt) {
          const diff = completedAssignment.completedAt.getTime() - incident.reportedTimestamp.getTime();
          if (diff >= 0) {
            resolutionTimes.push(diff / 60000); // Convert to minutes
          }
        }
      }
    }

    const avgResolutionTimeMinutes = resolutionTimes.length > 0
      ? Math.round((resolutionTimes.reduce((a, b) => a + b, 0) / resolutionTimes.length) * 10) / 10
      : null;

    // ── Resource Utilization ───────────────────────────────────────────

    const totalResources = resources.length;
    const resourcesDispatched = resources.filter(
      (r) => r.status === 'DISPATCHED'
    ).length;
    const resourceUtilizationPct = totalResources > 0
      ? Math.round((resourcesDispatched / totalResources) * 100)
      : 0;

    // Group by resource type
    const resourceTypeMap: Record<string, { available: number; dispatched: number; total: number }> = {};
    for (const r of resources) {
      if (!resourceTypeMap[r.type]) {
        resourceTypeMap[r.type] = { available: 0, dispatched: 0, total: 0 };
      }
      resourceTypeMap[r.type].total++;
      if (r.status === 'AVAILABLE') resourceTypeMap[r.type].available++;
      if (r.status === 'DISPATCHED') resourceTypeMap[r.type].dispatched++;
    }

    const resourceUtilization = Object.entries(resourceTypeMap).map(([type, data]) => ({
      type,
      ...data,
    }));

    // ── Severity Distribution ─────────────────────────────────────────

    const severityMap: Record<string, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    incidents.forEach((i) => {
      if (severityMap[i.severity] !== undefined) severityMap[i.severity]++;
    });
    const severityDistribution = Object.entries(severityMap).map(([label, count]) => ({
      label,
      count,
      color: SEVERITY_COLORS[label] || '#64748b',
    }));

    // ── Type Distribution ─────────────────────────────────────────────

    const typeMap: Record<string, number> = {};
    incidents.forEach((i) => {
      typeMap[i.incidentType] = (typeMap[i.incidentType] || 0) + 1;
    });
    const typeDistribution = Object.entries(typeMap)
      .map(([type, count]) => ({
        label: TYPE_LABELS[type] || type,
        count,
        color: TYPE_COLORS[type] || '#64748b',
      }))
      .sort((a, b) => b.count - a.count);

    // ── Status Distribution ───────────────────────────────────────────

    const statusMap: Record<string, number> = {};
    incidents.forEach((i) => {
      statusMap[i.status] = (statusMap[i.status] || 0) + 1;
    });
    const statusDistribution = Object.entries(statusMap)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    // ── Priority Distribution ─────────────────────────────────────────

    const priorityMap: Record<string, number> = {};
    incidents.forEach((i) => {
      priorityMap[i.priority] = (priorityMap[i.priority] || 0) + 1;
    });
    const priorityDistribution = Object.entries(priorityMap)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    // ── Timeline Over Time (incidents per day) ────────────────────────

    const dateMap: Record<string, number> = {};
    incidents.forEach((i) => {
      const date = i.reportedTimestamp.toISOString().slice(0, 10);
      dateMap[date] = (dateMap[date] || 0) + 1;
    });
    const timelineOverTime = Object.entries(dateMap)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // ── Location Hotspots ─────────────────────────────────────────────

    const locationMap: Record<string, { count: number; severities: string[] }> = {};
    incidents.forEach((i) => {
      const key = i.locationDescription;
      if (!locationMap[key]) locationMap[key] = { count: 0, severities: [] };
      locationMap[key].count++;
      locationMap[key].severities.push(i.severity);
    });
    const locationHotspots = Object.entries(locationMap)
      .map(([location, data]) => {
        const sevPriority: Record<string, number> = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };
        const avgSev = data.severities.reduce(
          (sum, s) => sum + (sevPriority[s] ?? 0), 0
        ) / data.severities.length;
        const avgSeverity = avgSev >= 2.5 ? 'CRITICAL' : avgSev >= 1.5 ? 'HIGH' : avgSev >= 0.5 ? 'MEDIUM' : 'LOW';
        return { location, count: data.count, avgSeverity };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // ── Recent Incidents (last 10) ────────────────────────────────────

    const recentIncidents = incidents.slice(0, 10).map((i) => ({
      id: i.id,
      trackingNumber: i.trackingNumber,
      incidentType: i.incidentType,
      severity: i.severity,
      status: i.status,
      triageScore: i.triageScore,
      locationDescription: i.locationDescription,
      reportedTimestamp: i.reportedTimestamp.toISOString(),
    }));

    // ── Hospital Metrics ────────────────────────────────────────────────
    const hospitals = await prisma.hospital.findMany({
      select: {
        id: true,
        activeStatus: true,
        totalBeds: true,
        availableBeds: true,
        icuBeds: true,
        traumaLevel: true,
      },
    });

    const totalHospitals = hospitals.length;
    const activeHospitals = hospitals.filter(h => h.activeStatus).length;
    const totalBeds = hospitals.reduce((sum, h) => sum + h.totalBeds, 0);
    const availableBeds = hospitals.reduce((sum, h) => sum + h.availableBeds, 0);
    const totalIcuBeds = hospitals.reduce((sum, h) => sum + h.icuBeds, 0);
    // ICU available beds are not tracked separately in schema — approximate from icuBeds
    const availableIcuBeds = Math.round(totalIcuBeds * 0.3); // Estimate 30% available
    const traumaLevels = hospitals.filter(h => h.traumaLevel > 0).map(h => h.traumaLevel);
    const avgTraumaLevel = traumaLevels.length > 0
      ? Math.round((traumaLevels.reduce((a, b) => a + b, 0) / traumaLevels.length) * 10) / 10
      : null;

    return {
      kpis: {
        totalIncidents,
        activeIncidents,
        criticalIncidents,
        resolvedIncidents,
        cancelledIncidents,
        avgResponseTimeMinutes,
        avgDispatchTimeMinutes,
        avgResolutionTimeMinutes,
        avgTriageScore,
        resolutionRate,
        totalCasualties,
        totalUnconscious,
        resourcesDispatched,
        totalResources,
        resourceUtilizationPct,
      },
      severityDistribution,
      typeDistribution,
      statusDistribution,
      priorityDistribution,
      timelineOverTime,
      locationHotspots,
      resourceUtilization,
      hospitalMetrics: {
        totalHospitals,
        activeHospitals,
        totalBeds,
        availableBeds,
        totalIcuBeds,
        availableIcuBeds,
        avgTraumaLevel,
      },
      responsePerformance: {
        avgMinutes: avgResponseTimeMinutes,
        fastestMinutes,
        slowestMinutes,
        withinTarget,
        outsideTarget,
        targetMinutes: TARGET_RESPONSE_MINUTES,
      },
      recentIncidents,
    };
  }
}
