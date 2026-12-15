import { prisma } from '../repositories/prisma.client.js';
import { NotFoundError, BadRequestError } from '../utils/errors.js';
import { AuditService } from './audit.service.js';
import { NotificationTrigger } from './notification.service.js';

// ── Recommendation Types ──────────────────────────────────────────────────

interface IncidentData {
  id: string;
  trackingNumber: string;
  incidentType: string;
  priority: string;
  severity: string;
  status: string;
  triageScore: number;
  triageReasoning: string | null;
  recommendedResources: string | null;
  casualtyCount: number;
  unconsciousCount: number;
  hasFire: boolean;
  hasHazmat: boolean;
  hasTrauma: boolean;
  hasRoadBlockage: boolean;
  chiefComplaint: string;
  locationDescription: string;
  latitude: number;
  longitude: number;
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

interface RecommendationFactor {
  name: string;
  weight: number;
  description: string;
  direction: 'increase' | 'decrease' | 'neutral';
}

// ── Constants ─────────────────────────────────────────────────────────────

const ESI_LEVELS = [
  { min: 80, priority: 'ESI_1', severity: 'CRITICAL' },
  { min: 60, priority: 'ESI_2', severity: 'HIGH' },
  { min: 35, priority: 'ESI_3', severity: 'MEDIUM' },
  { min: 15, priority: 'ESI_4', severity: 'LOW' },
  { min: 0, priority: 'ESI_5', severity: 'LOW' },
] as const;

const INCIDENT_TYPE_RISK: Record<string, { baseRisk: number; defaultResources: string[]; description: string }> = {
  ROAD_ACCIDENT: {
    baseRisk: 35,
    defaultResources: ['AMBULANCE', 'POLICE'],
    description: 'Road accidents typically require rapid medical response and traffic management',
  },
  FIRE_EXPLOSION: {
    baseRisk: 40,
    defaultResources: ['FIRE_STATION', 'AMBULANCE', 'POLICE'],
    description: 'Fire and explosion incidents require fire suppression, medical standby, and scene security',
  },
  MEDICAL_EMERGENCY: {
    baseRisk: 30,
    defaultResources: ['AMBULANCE'],
    description: 'Medical emergencies require prompt ambulance dispatch and hospital coordination',
  },
  HAZMAT_SPILL: {
    baseRisk: 45,
    defaultResources: ['FIRE_STATION', 'HAZMAT_UNIT', 'POLICE', 'AMBULANCE'],
    description: 'Hazardous material incidents require specialized containment, evacuation support, and medical standby',
  },
  STRUCTURAL_COLLAPSE: {
    baseRisk: 40,
    defaultResources: ['FIRE_STATION', 'AMBULANCE', 'POLICE'],
    description: 'Structural collapse requires search-and-rescue capability and rapid medical response',
  },
};

// ── Service ───────────────────────────────────────────────────────────────

export class AiTriageService {
  /**
   * Generate a deterministic, explainable AI triage recommendation for an incident.
   * This is a decision-support tool — not a replacement for professional judgment.
   */
  static async generateRecommendation(incidentId: string): Promise<TriageRecommendation> {
    const incident = await prisma.emergencyIncident.findUnique({
      where: { id: incidentId },
    });

    if (!incident) {
      throw new NotFoundError('Emergency incident not found.');
    }

    // Check if a PENDING recommendation already exists
    const existingPending = await prisma.aIRecommendation.findFirst({
      where: { incidentId, humanAction: 'PENDING' },
    });

    if (existingPending) {
      return this.formatRecommendation(existingPending);
    }

    // ── Compute recommendation ────────────────────────────────────────

    const factors: RecommendationFactor[] = [];
    const riskFactors: string[] = [];
    let score = 0;

    // 1. Incident Type Risk
    const typeConfig = INCIDENT_TYPE_RISK[incident.incidentType] || INCIDENT_TYPE_RISK.MEDICAL_EMERGENCY;
    score += typeConfig.baseRisk;
    factors.push({
      name: 'Incident Type',
      weight: typeConfig.baseRisk,
      description: typeConfig.description,
      direction: 'increase',
    });

    // 2. Casualty Count
    if (incident.casualtyCount > 0) {
      const casualtyWeight = Math.min(incident.casualtyCount * 8, 32);
      score += casualtyWeight;
      factors.push({
        name: 'Casualty Count',
        weight: casualtyWeight,
        description: `${incident.casualtyCount} casualty/casualties reported — increases response urgency`,
        direction: 'increase',
      });
      if (incident.casualtyCount >= 3) {
        riskFactors.push(`High casualty count (${incident.casualtyCount})`);
      }
    }

    // 3. Unconscious Patients (highest urgency indicator)
    if (incident.unconsciousCount > 0) {
      const unconsciousWeight = incident.unconsciousCount * 15;
      score += unconsciousWeight;
      factors.push({
        name: 'Unconscious Patients',
        weight: unconsciousWeight,
        description: `${incident.unconsciousCount} unconscious patient(s) — critical life-threatening indicator`,
        direction: 'increase',
      });
      riskFactors.push(`Unconscious patients detected (${incident.unconsciousCount})`);
    }

    // 4. Trauma
    if (incident.hasTrauma) {
      score += 12;
      factors.push({
        name: 'Trauma Indicators',
        weight: 12,
        description: 'Trauma injuries present — requires trauma-capable hospital and surgical readiness',
        direction: 'increase',
      });
      riskFactors.push('Trauma injuries present');
    }

    // 5. Fire
    if (incident.hasFire) {
      score += 10;
      factors.push({
        name: 'Active Fire',
        weight: 10,
        description: 'Active fire reported — requires fire suppression resources',
        direction: 'increase',
      });
      riskFactors.push('Active fire reported');
    }

    // 6. Hazmat
    if (incident.hasHazmat) {
      score += 12;
      factors.push({
        name: 'Hazardous Materials',
        weight: 12,
        description: 'Hazmat indicators present — requires specialized containment and exclusion zone',
        direction: 'increase',
      });
      riskFactors.push('Hazardous material indicators');
    }

    // 7. Road Blockage
    if (incident.hasRoadBlockage) {
      score += 6;
      factors.push({
        name: 'Road Blockage',
        weight: 6,
        description: 'Road blockage reported — traffic management and alternative route planning needed',
        direction: 'increase',
      });
    }

    // 8. Chief Complaint Analysis (keyword-based)
    const complaint = incident.chiefComplaint.toLowerCase();
    const urgentKeywords = ['chest pain', 'difficulty breathing', 'stabbing', 'shooting', 'explosion', 'trapped', 'bleeding', 'unconscious', 'drowning', 'electrocution'];
    const matchingKeywords = urgentKeywords.filter((kw) => complaint.includes(kw));
    if (matchingKeywords.length > 0) {
      const keywordWeight = Math.min(matchingKeywords.length * 5, 15);
      score += keywordWeight;
      factors.push({
        name: 'Chief Complaint Analysis',
        weight: keywordWeight,
        description: `Keywords detected in complaint: "${matchingKeywords.join('", "')}" — elevated urgency`,
        direction: 'increase',
      });
      if (matchingKeywords.length >= 2) {
        riskFactors.push(`Multiple urgent keywords in chief complaint: ${matchingKeywords.join(', ')}`);
      }
    } else {
      factors.push({
        name: 'Chief Complaint Analysis',
        weight: 0,
        description: 'No critical keywords detected in chief complaint — standard assessment applies',
        direction: 'neutral',
      });
    }

    // Cap score at 100
    score = Math.min(score, 100);

    // Map score to ESI level
    let recommendedPriority = 'ESI_5';
    let recommendedSeverity = 'LOW';
    for (const level of ESI_LEVELS) {
      if (score >= level.min) {
        recommendedPriority = level.priority;
        recommendedSeverity = level.severity;
        break;
      }
    }

    // Confidence score (based on data completeness)
    const dataPoints = [
      incident.incidentType,
      incident.chiefComplaint,
      incident.casualtyCount,
      incident.latitude,
      incident.longitude,
    ];
    const completeness = dataPoints.filter(Boolean).length / dataPoints.length;
    const confidenceScore = Math.round(completeness * 85 + score * 0.15);

    // Recommended resources
    const recommendedResources = [...typeConfig.defaultResources];
    if (recommendedSeverity === 'CRITICAL' || recommendedSeverity === 'HIGH') {
      if (!recommendedResources.includes('TRAUMA_TEAM')) {
        recommendedResources.push('TRAUMA_TEAM');
      }
    }
    if (incident.hasFire && !recommendedResources.includes('FIRE_STATION')) {
      recommendedResources.push('FIRE_STATION');
    }
    if (incident.hasHazmat && !recommendedResources.includes('HAZMAT_UNIT')) {
      recommendedResources.push('HAZMAT_UNIT');
    }

    // Generate reasoning summary
    const reasoningParts: string[] = [];
    reasoningParts.push(`Triage score: ${score}/100 → ${recommendedPriority} (${recommendedSeverity}).`);
    if (riskFactors.length > 0) {
      reasoningParts.push(`Risk factors: ${riskFactors.join('; ')}.`);
    }
    reasoningParts.push(`Recommended response: ${recommendedResources.join(', ')}.`);
    reasoningParts.push(`Confidence: ${confidenceScore}% (based on data completeness and risk analysis).`);

    const reasoningSummary = reasoningParts.join(' ');

    // Store in database
    const recommendation = await prisma.aIRecommendation.create({
      data: {
        incidentId,
        promptVersion: 'lifelink-triage-v1.0',
        recommendedEsiLevel: parseInt(recommendedPriority.replace('ESI_', '')),
        confidenceScore: confidenceScore / 100,
        riskFactors: JSON.stringify(riskFactors),
        reasoningSummary,
        humanAction: 'PENDING',
      },
    });

    // Audit log
    await AuditService.log({
      action: 'AI_TRIAGE_RECOMMENDED',
      entityType: 'AIRecommendation',
      entityId: recommendation.id,
      payloadAfter: {
        incidentId,
        incidentTracking: incident.trackingNumber,
        recommendedPriority,
        recommendedSeverity,
        recommendedResources,
        confidenceScore,
        triageScore: score,
        riskFactors,
      },
    });

    // Trigger notification
    await NotificationTrigger.onTriageRecommended({
      incidentId,
      trackingNumber: incident.trackingNumber,
      recommendedSeverity,
      recommendedPriority,
      confidenceScore,
    });

    return {
      id: recommendation.id,
      incidentId,
      recommendedSeverity,
      recommendedPriority,
      recommendedResources,
      confidenceScore,
      reasoningSummary,
      riskFactors,
      factors,
      humanAction: 'PENDING',
      createdAt: recommendation.createdAt.toISOString(),
    };
  }

  /**
   * Get the latest recommendation for an incident (regardless of status).
   */
  static async getRecommendation(incidentId: string): Promise<TriageRecommendation | null> {
    const recommendation = await prisma.aIRecommendation.findFirst({
      where: { incidentId },
      orderBy: { createdAt: 'desc' },
    });

    if (!recommendation) return null;

    return this.formatRecommendation(recommendation);
  }

  /**
   * Get all recommendations for an incident.
   */
  static async getRecommendationHistory(incidentId: string) {
    const recommendations = await prisma.aIRecommendation.findMany({
      where: { incidentId },
      include: { reviewer: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return recommendations.map((r) => ({
      id: r.id,
      incidentId: r.incidentId,
      recommendedEsiLevel: r.recommendedEsiLevel,
      confidenceScore: r.confidenceScore,
      reasoningSummary: r.reasoningSummary,
      riskFactors: r.riskFactors ? JSON.parse(r.riskFactors) : [],
      humanAction: r.humanAction,
      overrideReason: r.overrideReason,
      reviewer: r.reviewer,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /**
   * Accept an AI recommendation.
   */
  static async acceptRecommendation(
    recommendationId: string,
    userId: string,
    ipAddress?: string,
  ) {
    const recommendation = await prisma.aIRecommendation.findUnique({
      where: { id: recommendationId },
      include: { incident: true },
    });

    if (!recommendation) throw new NotFoundError('Recommendation not found.');
    if (recommendation.humanAction !== 'PENDING') {
      throw new BadRequestError(`Recommendation has already been ${recommendation.humanAction.toLowerCase()}.`);
    }

    // Update the recommendation
    const updated = await prisma.aIRecommendation.update({
      where: { id: recommendationId },
      data: {
        humanAction: 'ACCEPTED',
        reviewerId: userId,
      },
    });

    // Update incident priority/severity to match recommendation
    const esiLevel = recommendation.recommendedEsiLevel;
    let priority = 'ESI_5';
    let severity = 'LOW';
    for (const level of ESI_LEVELS) {
      if (esiLevel <= parseInt(level.priority.replace('ESI_', ''))) {
        // Actually map by score
      }
    }
    // Map ESI level to priority string and severity
    const esiMap: Record<number, { priority: string; severity: string }> = {
      1: { priority: 'ESI_1', severity: 'CRITICAL' },
      2: { priority: 'ESI_2', severity: 'HIGH' },
      3: { priority: 'ESI_3', severity: 'MEDIUM' },
      4: { priority: 'ESI_4', severity: 'LOW' },
      5: { priority: 'ESI_5', severity: 'LOW' },
    };
    const mapped = esiMap[recommendation.recommendedEsiLevel] || esiMap[3];

    await prisma.emergencyIncident.update({
      where: { id: recommendation.incidentId },
      data: {
        priority: mapped.priority,
        severity: mapped.severity,
      },
    });

    // Audit log
    await AuditService.log({
      userId,
      action: 'AI_TRIAGE_ACCEPTED',
      entityType: 'AIRecommendation',
      entityId: recommendationId,
      payloadBefore: {
        priority: recommendation.incident.priority,
        severity: recommendation.incident.severity,
      },
      payloadAfter: {
        recommendedPriority: mapped.priority,
        recommendedSeverity: mapped.severity,
        recommendationId,
        incidentTracking: recommendation.incident.trackingNumber,
      },
      ipAddress,
    });

    // Trigger notification
    const acceptUser = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await NotificationTrigger.onTriageAccepted({
      incidentId: recommendation.incidentId,
      trackingNumber: recommendation.incident.trackingNumber,
      priority: mapped.priority,
      severity: mapped.severity,
      operatorName: acceptUser?.name || 'Operator',
    });

    return {
      id: updated.id,
      humanAction: updated.humanAction,
      recommendedPriority: mapped.priority,
      recommendedSeverity: mapped.severity,
    };
  }

  /**
   * Override an AI recommendation with operator decision.
   */
  static async overrideRecommendation(
    recommendationId: string,
    userId: string,
    overrideData: {
      severity: string;
      priority: string;
      overrideReason: string;
    },
    ipAddress?: string,
  ) {
    const recommendation = await prisma.aIRecommendation.findUnique({
      where: { id: recommendationId },
      include: { incident: true },
    });

    if (!recommendation) throw new NotFoundError('Recommendation not found.');
    if (recommendation.humanAction !== 'PENDING') {
      throw new BadRequestError(`Recommendation has already been ${recommendation.humanAction.toLowerCase()}.`);
    }

    if (!overrideData.overrideReason || overrideData.overrideReason.trim().length < 10) {
      throw new BadRequestError('Override reason is required and must be at least 10 characters.');
    }

    const validSeverities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const validPriorities = ['ESI_1', 'ESI_2', 'ESI_3', 'ESI_4', 'ESI_5'];

    if (!validSeverities.includes(overrideData.severity)) {
      throw new BadRequestError(`Invalid severity: ${overrideData.severity}`);
    }
    if (!validPriorities.includes(overrideData.priority)) {
      throw new BadRequestError(`Invalid priority: ${overrideData.priority}`);
    }

    // Update recommendation
    const updated = await prisma.aIRecommendation.update({
      where: { id: recommendationId },
      data: {
        humanAction: 'OVERRIDDEN',
        reviewerId: userId,
        overrideReason: overrideData.overrideReason,
      },
    });

    // Update incident with operator's decision
    await prisma.emergencyIncident.update({
      where: { id: recommendation.incidentId },
      data: {
        priority: overrideData.priority,
        severity: overrideData.severity,
      },
    });

    // Audit log
    const esiMap: Record<string, string> = {
      ESI_1: 'CRITICAL', ESI_2: 'HIGH', ESI_3: 'MEDIUM', ESI_4: 'LOW', ESI_5: 'LOW',
    };
    await AuditService.log({
      userId,
      action: 'AI_TRIAGE_OVERRIDDEN',
      entityType: 'AIRecommendation',
      entityId: recommendationId,
      payloadBefore: {
        recommendedPriority: `ESI_${recommendation.recommendedEsiLevel}`,
        recommendedSeverity: esiMap[`ESI_${recommendation.recommendedEsiLevel}`] || 'MEDIUM',
        confidenceScore: recommendation.confidenceScore,
      },
      payloadAfter: {
        overridePriority: overrideData.priority,
        overrideSeverity: overrideData.severity,
        overrideReason: overrideData.overrideReason,
        incidentTracking: recommendation.incident.trackingNumber,
      },
      ipAddress,
    });

    // Trigger notification
    const overrideUser = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await NotificationTrigger.onTriageOverridden({
      incidentId: recommendation.incidentId,
      trackingNumber: recommendation.incident.trackingNumber,
      overridePriority: overrideData.priority,
      overrideSeverity: overrideData.severity,
      operatorName: overrideUser?.name || 'Operator',
      overrideReason: overrideData.overrideReason,
    });

    return {
      id: updated.id,
      humanAction: updated.humanAction,
      overridePriority: overrideData.priority,
      overrideSeverity: overrideData.severity,
      overrideReason: overrideData.overrideReason,
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────────

  private static formatRecommendation(rec: {
    id: string;
    incidentId: string;
    recommendedEsiLevel: number;
    confidenceScore: number;
    reasoningSummary: string;
    riskFactors: string | null;
    humanAction?: string;
    createdAt: Date;
  }): TriageRecommendation {
    const esiMap: Record<number, { priority: string; severity: string }> = {
      1: { priority: 'ESI_1', severity: 'CRITICAL' },
      2: { priority: 'ESI_2', severity: 'HIGH' },
      3: { priority: 'ESI_3', severity: 'MEDIUM' },
      4: { priority: 'ESI_4', severity: 'LOW' },
      5: { priority: 'ESI_5', severity: 'LOW' },
    };
    const mapped = esiMap[rec.recommendedEsiLevel] || esiMap[3];

    return {
      id: rec.id,
      incidentId: rec.incidentId,
      recommendedSeverity: mapped.severity,
      recommendedPriority: mapped.priority,
      recommendedResources: [],
      confidenceScore: Math.round(rec.confidenceScore * 100),
      reasoningSummary: rec.reasoningSummary,
      riskFactors: rec.riskFactors ? JSON.parse(rec.riskFactors) : [],
      factors: [],
      humanAction: rec.humanAction || 'PENDING',
      createdAt: rec.createdAt.toISOString(),
    };
  }
}
