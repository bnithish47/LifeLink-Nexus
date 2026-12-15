// ── Routing Service ──────────────────────────────────────────────────────
// Clean abstraction for road routing. Uses OSRM (Open Source Routing Machine)
// which is free and requires no API key. Falls back to straight-line when
// OSRM is unavailable.

export interface RoutePoint {
  lat: number;
  lng: number;
}

export interface RouteResult {
  /** Route coordinates as [lat, lng] pairs for map display */
  coordinates: [number, number][];
  /** Total distance in kilometers */
  distanceKm: number;
  /** Estimated travel time in seconds */
  durationSeconds: number;
  /** Whether this is a real road route or a straight-line fallback */
  isRealRoute: boolean;
  /** Human-readable distance */
  distanceFormatted: string;
  /** Human-readable duration */
  durationFormatted: string;
}

// ── OSRM Public Server ──────────────────────────────────────────────────
// OSRM demo server (free, no key required). For production, self-host or use
// a commercial routing provider.

const OSRM_BASE = 'https://router.project-osrm.org';

/**
 * Calculate a real road route between two points using OSRM.
 * Falls back to straight-line estimation if OSRM is unavailable.
 */
export async function getRoute(
  origin: RoutePoint,
  destination: RoutePoint,
): Promise<RouteResult> {
  try {
    // OSRM expects lng,lat order
    const url = `${OSRM_BASE}/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=false`;

    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`OSRM returned ${response.status}`);
    }

    const data = await response.json();

    if (!data.routes || data.routes.length === 0) {
      throw new Error('No route found');
    }

    const route = data.routes[0];
    const coords: [number, number][] = route.geometry.coordinates.map(
      (c: [number, number]) => [c[1], c[0]], // Convert lng,lat → lat,lng
    );

    const distanceKm = route.distance / 1000;
    const durationSeconds = route.duration;

    return {
      coordinates: coords,
      distanceKm,
      durationSeconds,
      isRealRoute: true,
      distanceFormatted: formatDistance(distanceKm),
      durationFormatted: formatDuration(durationSeconds),
    };
  } catch {
    // Fallback: straight-line with estimated speed
    return getFallbackRoute(origin, destination);
  }
}

/**
 * Get routes from an origin to multiple destinations efficiently.
 * Uses OSRM table API when possible, falls back to individual requests.
 */
export async function getRoutesFromOrigin(
  origin: RoutePoint,
  destinations: RoutePoint[],
): Promise<RouteResult[]> {
  if (destinations.length === 0) return [];

  // For small numbers, just do individual requests
  if (destinations.length <= 5) {
    return Promise.all(destinations.map((d) => getRoute(origin, d)));
  }

  // For larger numbers, use OSRM table API
  try {
    const coords = [origin, ...destinations]
      .map((p) => `${p.lng},${p.lat}`)
      .join(';');

    const url = `${OSRM_BASE}/table/v1/driving/${coords}?annotations=distance,duration`;

    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`OSRM table returned ${response.status}`);

    const data = await response.json();

    if (!data.distances || !data.durations) {
      throw new Error('No table data');
    }

    // First row is origin → each destination
    return destinations.map((dest, i) => {
      const distMeters = data.distances[0][i + 1];
      const durSeconds = data.durations[0][i + 1];
      const distanceKm = distMeters / 1000;

      return {
        coordinates: [
          [origin.lat, origin.lng],
          [dest.lat, dest.lng],
        ],
        distanceKm,
        durationSeconds: durSeconds,
        isRealRoute: true,
        distanceFormatted: formatDistance(distanceKm),
        durationFormatted: formatDuration(durSeconds),
      };
    });
  } catch {
    // Fallback to individual requests for first 5
    return Promise.all(
      destinations.slice(0, 5).map((d) => getRoute(origin, d)),
    );
  }
}

/**
 * Fallback route when OSRM is unavailable.
 * Uses straight-line distance with estimated urban driving speed (30 km/h).
 */
function getFallbackRoute(
  origin: RoutePoint,
  destination: RoutePoint,
): RouteResult {
  // Inline haversine to avoid circular dependency
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(destination.lat - origin.lat);
  const dLng = toRad(destination.lng - origin.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(origin.lat)) * Math.cos(toRad(destination.lat)) * Math.sin(dLng / 2) ** 2;
  const distanceKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  // Estimate travel time at 30 km/h average urban speed
  const durationSeconds = Math.round((distanceKm / 30) * 3600);

  return {
    coordinates: [
      [origin.lat, origin.lng],
      [destination.lat, destination.lng],
    ],
    distanceKm,
    durationSeconds,
    isRealRoute: false,
    distanceFormatted: formatDistance(distanceKm),
    durationFormatted: formatDuration(durationSeconds),
  };
}

// ── Formatters ──────────────────────────────────────────────────────────

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 1) return '< 1 min';
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remainMins = mins % 60;
  return remainMins > 0 ? `${hrs}h ${remainMins}m` : `${hrs}h`;
}
