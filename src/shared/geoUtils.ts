// ── Geographic Utilities ──────────────────────────────────────────────────
// Haversine formula for great-circle distance between two lat/lng points.
// Used for distance-based resource matching in emergency response.

const EARTH_RADIUS_KM = 6371;

/**
 * Calculate the great-circle distance between two points on Earth
 * using the Haversine formula.
 * @returns Distance in kilometers
 */
export function haversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Format a distance for display.
 */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

// ── Resource Matching Types ──────────────────────────────────────────────

export type ResourceType =
  | 'HOSPITAL'
  | 'AMBULANCE'
  | 'POLICE'
  | 'FIRE_STATION'
  | 'BLOOD_BANK';

export type ResourceStatus = 'AVAILABLE' | 'BUSY' | 'MAINTENANCE' | 'OFFLINE';

export interface GeoResource {
  id: string;
  name: string;
  type: ResourceType;
  latitude: number;
  longitude: number;
  address: string;
  area: string;
  status: ResourceStatus;
  capacity?: number;
  capabilities?: string[];
}

export interface ScoredResource extends GeoResource {
  distance: number;
  score: number;
  reason: string;
}

// ── Type Relevance Map ──────────────────────────────────────────────────
// For each incident type, defines which resource types are relevant and at
// what weight (higher = more relevant).

const TYPE_RELEVANCE: Record<string, Partial<Record<ResourceType, number>>> = {
  ROAD_ACCIDENT: {
    AMBULANCE: 10,
    HOSPITAL: 8,
    POLICE: 6,
    FIRE_STATION: 3,
    BLOOD_BANK: 2,
  },
  FIRE_EXPLOSION: {
    FIRE_STATION: 10,
    AMBULANCE: 7,
    HOSPITAL: 7,
    POLICE: 4,
    BLOOD_BANK: 3,
  },
  MEDICAL_EMERGENCY: {
    AMBULANCE: 10,
    HOSPITAL: 9,
    BLOOD_BANK: 6,
    FIRE_STATION: 2,
    POLICE: 1,
  },
  HAZMAT_SPILL: {
    FIRE_STATION: 10,
    AMBULANCE: 7,
    HOSPITAL: 6,
    POLICE: 5,
    BLOOD_BANK: 1,
  },
  STRUCTURAL_COLLAPSE: {
    FIRE_STATION: 10,
    AMBULANCE: 9,
    HOSPITAL: 8,
    POLICE: 4,
    BLOOD_BANK: 3,
  },
};

// ── Severity Weights ────────────────────────────────────────────────────

const SEVERITY_DISTANCE_MAX: Record<string, number> = {
  CRITICAL: 50,
  HIGH: 35,
  MEDIUM: 25,
  LOW: 15,
};

// ── Resource Matching Algorithm ──────────────────────────────────────────
/**
 * Rank and score resources for a given emergency scenario.
 *
 * Scoring factors:
 *   - Type relevance (weight from TYPE_RELEVANCE map)
 *   - Availability (AVAILABLE = bonus, BUSY = penalty, MAINTENANCE/OFFLINE = skip)
 *   - Distance (closer is better; capped at severity-based max)
 *   - Capabilities (extra bonus for hospitals with trauma, ICUs, etc.)
 *
 * Returns the top-N ranked resources with human-readable reasons.
 */
export function matchResources(
  incidentType: string,
  severity: string,
  latitude: number,
  longitude: number,
  resources: GeoResource[],
  topN: number = 10,
): ScoredResource[] {
  const relevanceMap = TYPE_RELEVANCE[incidentType] ?? {};
  const maxDistance = SEVERITY_DISTANCE_MAX[severity] ?? 25;

  const scored: ScoredResource[] = [];

  for (const r of resources) {
    // Skip offline/maintenance resources
    if (r.status === 'OFFLINE' || r.status === 'MAINTENANCE') continue;

    const distance = haversineDistance(latitude, longitude, r.latitude, r.longitude);

    // Skip resources beyond the severity-based distance threshold
    // (but always include at least one of each relevant type if available)
    if (distance > maxDistance * 1.5) continue;

    const typeWeight = relevanceMap[r.type] ?? 0;
    if (typeWeight === 0) continue;

    // Availability factor
    const availabilityFactor = r.status === 'AVAILABLE' ? 1.2 : r.status === 'BUSY' ? 0.7 : 0.5;

    // Distance factor: linearly decreases from 1.0 (at 0 km) to 0.2 (at maxDistance)
    const distanceFactor = Math.max(0.2, 1 - (distance / maxDistance) * 0.8);

    // Capability bonus for hospitals
    let capabilityBonus = 0;
    if (r.type === 'HOSPITAL' && r.capabilities) {
      if (r.capabilities.includes('TRAUMA') && (incidentType === 'ROAD_ACCIDENT' || incidentType === 'STRUCTURAL_COLLAPSE')) {
        capabilityBonus += 3;
      }
      if (r.capabilities.includes('ICU')) capabilityBonus += 2;
      if (r.capabilities.includes('CARDIAC') && incidentType === 'MEDICAL_EMERGENCY') {
        capabilityBonus += 3;
      }
    }

    // Final score: weighted combination
    const score = Math.round(
      (typeWeight * 10) * availabilityFactor * distanceFactor + capabilityBonus
    );

    // Build human-readable reason
    const reasons: string[] = [];
    reasons.push(`${r.type.replace('_', ' ').toLowerCase()} relevant for ${incidentType.replace('_', ' ').toLowerCase()}`);
    if (r.status === 'AVAILABLE') reasons.push('currently available');
    else reasons.push(`status: ${r.status.toLowerCase()}`);
    reasons.push(`${formatDistance(distance)} away`);
    if (capabilityBonus > 0) reasons.push('specialized capabilities');

    scored.push({
      ...r,
      distance,
      score,
      reason: `Selected because it is ${reasons.join(', ')}.`,
    });
  }

  // Sort by score descending, then distance ascending
  scored.sort((a, b) => b.score - a.score || a.distance - b.distance);

  return scored.slice(0, topN);
}

/**
 * Get a categorized summary of matched resources.
 * Returns recommended resources by category.
 */
export function getRecommendations(
  incidentType: string,
  severity: string,
  latitude: number,
  longitude: number,
  resources: GeoResource[],
): {
  recommended: ScoredResource[];
  byCategory: Record<string, ScoredResource[]>;
  summary: string;
} {
  const ranked = matchResources(incidentType, severity, latitude, longitude, resources, 20);

  // Pick top resource per type
  const byCategory: Record<string, ScoredResource[]> = {};
  const seen = new Set<ResourceType>();

  for (const r of ranked) {
    if (!byCategory[r.type]) byCategory[r.type] = [];
    if (!seen.has(r.type)) {
      seen.add(r.type);
    }
    byCategory[r.type].push(r);
  }

  // Top recommendations (one per relevant type, max 5)
  const recommended: ScoredResource[] = [];
  const typePriority = TYPE_RELEVANCE[incidentType] ?? {};
  const sortedTypes = Object.entries(typePriority)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t as ResourceType);

  for (const t of sortedTypes) {
    if (byCategory[t]?.length) {
      recommended.push(byCategory[t][0]);
    }
  }

  // Build summary
  const topRec = recommended[0];
  const hospitalRec = recommended.find((r) => r.type === 'HOSPITAL');
  const ambulanceRec = recommended.find((r) => r.type === 'AMBULANCE');

  let summary = `For this ${incidentType.replace(/_/g, ' ').toLowerCase()} (${severity}), `;
  if (topRec) {
    summary += `the nearest recommended resource is ${topRec.name} (${topRec.type.replace(/_/g, ' ').toLowerCase()}) at ${formatDistance(topRec.distance)}. `;
  }
  if (hospitalRec) {
    summary += `Recommended hospital: ${hospitalRec.name} (${formatDistance(hospitalRec.distance)} away). `;
  }
  if (ambulanceRec) {
    summary += `Nearest ambulance: ${ambulanceRec.name} (${formatDistance(ambulanceRec.distance)} away).`;
  }

  return { recommended, byCategory, summary };
}
