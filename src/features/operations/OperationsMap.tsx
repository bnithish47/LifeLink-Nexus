import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { getRoute, type RouteResult } from '../../shared/routingService';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  MapPin,
  Stethoscope,
  ShieldCheck,
  Flame,
  HeartPulse,
  Droplets,
  Truck,
  X,
  Crosshair,
  Filter,
  RotateCcw,
  AlertTriangle,
  Siren,
  Building,
  Radiation,
  Car,
  Clock,
  Radio,
  Eye,
  Navigation,
  Loader2,
  AlertCircle,
  Zap,
} from 'lucide-react';
import {
  type Incident,
  type IncidentType,
} from '../../api/incidentApi';
import type { ResourceMovementState, AssignedResourceWithLifecycle } from '../../api/resourceApi';
import {
  type GeoResource,
  type ResourceType,
  matchResources,
  formatDistance,
  haversineDistance,
} from '../../shared/geoUtils';
import { DEMO_RESOURCES } from '../../shared/demoData';
import styles from './OperationsMap.module.css';

// ── Types ──────────────────────────────────────────────────────────────────

interface MapFilters {
  incidentType: string;
  severity: string;
  status: string;
  resourceType: string;
  resourceStatus: string;
  search: string;
}

// Incident status is now driven by resource lifecycle, not manual buttons

const TYPE_CONFIG: Record<IncidentType, { label: string; icon: typeof Siren; color: string }> = {
  ROAD_ACCIDENT: { label: 'Road Accident', icon: Car, color: '#f59e0b' },
  FIRE_EXPLOSION: { label: 'Fire / Explosion', icon: Flame, color: '#ef4444' },
  MEDICAL_EMERGENCY: { label: 'Medical Emergency', icon: HeartPulse, color: '#3b82f6' },
  HAZMAT_SPILL: { label: 'Hazmat Spill', icon: Radiation, color: '#a855f7' },
  STRUCTURAL_COLLAPSE: { label: 'Structural Collapse', icon: Building, color: '#64748b' },
};

const RESOURCE_TYPE_CONFIG: Record<ResourceType, { label: string; icon: typeof Stethoscope; color: string }> = {
  HOSPITAL: { label: 'Hospital', icon: Stethoscope, color: '#22c55e' },
  AMBULANCE: { label: 'Ambulance', icon: Truck, color: '#3b82f6' },
  POLICE: { label: 'Police', icon: ShieldCheck, color: '#8b5cf6' },
  FIRE_STATION: { label: 'Fire Station', icon: Flame, color: '#ef4444' },
  BLOOD_BANK: { label: 'Blood Bank', icon: Droplets, color: '#ec4899' },
};

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f59e0b',
  MEDIUM: '#3b82f6',
  LOW: '#22c55e',
};

// ── Custom Leaflet Icons ───────────────────────────────────────────────────

function makeIncidentIcon(color: string, size: number = 30): L.DivIcon {
  return L.divIcon({
    className: 'incident-marker',
    html: `<div style="width:${size}px;height:${size}px;background:linear-gradient(135deg,${color},${color}bb);border:3px solid white;border-radius:50%;box-shadow:0 0 0 2px ${color}33,0 3px 12px ${color}55;display:grid;place-items:center;cursor:pointer;transition:transform 0.2s;">
      <svg width="${size * 0.4}" height="${size * 0.4}" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function makeResourceIcon(color: string, type: string): L.DivIcon {
  const isSquare = type === 'HOSPITAL' || type === 'BLOOD_BANK';
  const borderRadius = isSquare ? '4px' : '50%';
  return L.divIcon({
    className: 'resource-marker',
    html: `<div style="width:20px;height:20px;background:${color};border:2.5px solid white;border-radius:${borderRadius};box-shadow:0 2px 8px ${color}44;display:grid;place-items:center;transition:transform 0.2s;">
      <div style="width:6px;height:6px;background:white;border-radius:50%;opacity:0.9;"></div>
    </div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function makeRecommendedIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'recommended-marker',
    html: `<div style="width:34px;height:34px;background:${color};border:3px solid #22c55e;border-radius:50%;box-shadow:0 0 16px rgba(34,197,94,0.5),0 0 0 4px rgba(34,197,94,0.15),0 3px 10px ${color}44;display:grid;place-items:center;">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="white" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
    </div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function makeMovingResourceIcon(color: string, type: string, phase: string): L.DivIcon {
  const isSquare = type === 'HOSPITAL' || type === 'BLOOD_BANK';
  const borderRadius = isSquare ? '4px' : '50%';
  const pulseColor = phase === 'TO_HOSPITAL' ? '#f59e0b' : '#3b82f6';
  const pulseOpacity = phase === 'IDLE' ? '0' : '0.4';
  return L.divIcon({
    className: 'moving-resource-marker',
    html: `<div style="position:relative;width:28px;height:28px;">
      <div style="position:absolute;inset:-6px;background:${pulseColor};border-radius:50%;opacity:${pulseOpacity};animation:pulse-ring 2s ease-out infinite;"></div>
      <div style="width:28px;height:28px;background:${color};border:3px solid white;border-radius:${borderRadius};box-shadow:0 0 12px ${color}88,0 2px 8px rgba(0,0,0,0.4);display:grid;place-items:center;position:relative;z-index:1;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="white" stroke="none">
          ${type === 'AMBULANCE' ? '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C1.4 11.3 1 12.2 1 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>' : type === 'POLICE' ? '<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>' : '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>'}
        </svg>
      </div>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

const SEVERITY_ICONS: Record<string, L.DivIcon> = {
  CRITICAL: makeIncidentIcon('#ef4444'),
  HIGH: makeIncidentIcon('#f59e0b'),
  MEDIUM: makeIncidentIcon('#3b82f6'),
  LOW: makeIncidentIcon('#22c55e'),
};

// ── Map View Controller ────────────────────────────────────────────────────

function MapViewController({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom, { duration: 1 });
  }, [center, zoom, map]);
  return null;
}

// ── Component ──────────────────────────────────────────────────────────────

interface OperationsMapProps {
  incidents: Incident[];
  onIncidentSelect?: (incident: Incident) => void;
  isLoading?: boolean;
  movements?: ResourceMovementState[];
  assignedResources?: AssignedResourceWithLifecycle[];
  selectedAssignmentId?: string | null;
}

export function OperationsMap({ incidents, onIncidentSelect, isLoading = false, movements = [], assignedResources = [], selectedAssignmentId = null }: OperationsMapProps) {
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([12.3118, 76.6527]);
  const [mapZoom, setMapZoom] = useState(12);
  const [filters, setFilters] = useState<MapFilters>({
    incidentType: '',
    severity: '',
    status: '',
    resourceType: '',
    resourceStatus: '',
    search: '',
  });
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading'>('idle');
  const [showFilters, setShowFilters] = useState(true);
  const [showLegend, setShowLegend] = useState(true);
  const [selectedRoutes, setSelectedRoutes] = useState<RouteResult[]>([]);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [dispatchedRoute, setDispatchedRoute] = useState<RouteResult | null>(null);
  const [dispatchedRouteLoading, setDispatchedRouteLoading] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);

  // ── Filtered Data ──────────────────────────────────────────────────

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (filters.incidentType && inc.incidentType !== filters.incidentType) return false;
      if (filters.severity && inc.severity !== filters.severity) return false;
      if (filters.status && inc.status !== filters.status) return false;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        if (
          !inc.trackingNumber.toLowerCase().includes(q) &&
          !inc.locationDescription.toLowerCase().includes(q) &&
          !inc.chiefComplaint.toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });
  }, [incidents, filters]);

  const filteredResources = useMemo(() => {
    return DEMO_RESOURCES.filter((res) => {
      if (filters.resourceType && res.type !== filters.resourceType) return false;
      if (filters.resourceStatus && res.status !== filters.resourceStatus) return false;
      return true;
    });
  }, [filters]);

  // ── Recommendations for selected incident ──────────────────────────

  const recommendations = useMemo(() => {
    if (!selectedIncident) return [];
    return matchResources(
      selectedIncident.incidentType,
      selectedIncident.severity,
      selectedIncident.latitude,
      selectedIncident.longitude,
      DEMO_RESOURCES,
      8,
    );
  }, [selectedIncident]);

  const recommendedIds = useMemo(() => {
    return new Set(recommendations.map((r) => r.id));
  }, [recommendations]);

  // ── Handlers ───────────────────────────────────────────────────────

  const handleIncidentClick = useCallback((inc: Incident) => {
    setSelectedIncident(inc);
    setSelectedRoutes([]);
    setSelectedResourceId(null);
    setMapCenter([inc.latitude, inc.longitude]);
    setMapZoom(14);
    onIncidentSelect?.(inc);
  }, [onIncidentSelect]);

  const handleResourceClick = useCallback((res: GeoResource) => {
    setMapCenter([res.latitude, res.longitude]);
    setMapZoom(15);
  }, []);

  const handleRecommendedResourceClick = useCallback((recId: string, lat: number, lng: number) => {
    setSelectedResourceId((prev) => (prev === recId ? null : recId));
    setMapCenter([lat, lng]);
    setMapZoom(15);
  }, []);

  const handleCenterOnIncident = useCallback(() => {
    if (!selectedIncident) return;
    setMapCenter([selectedIncident.latitude, selectedIncident.longitude]);
    setMapZoom(15);
  }, [selectedIncident]);

  const handleFilterChange = (key: keyof MapFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleClearFilters = () => {
    setFilters({ incidentType: '', severity: '', status: '', resourceType: '', resourceStatus: '', search: '' });
  };

  const handleResetView = () => {
    setMapCenter([12.3118, 76.6527]);
    setMapZoom(12);
    setSelectedIncident(null);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    setGeoStatus('loading');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoStatus('idle');
        setMapCenter([pos.coords.latitude, pos.coords.longitude]);
        setMapZoom(14);
      },
      () => {
        setGeoStatus('idle');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };



  // ── Fetch real routes when incident selected ──────────────────────

  useEffect(() => {
    if (!selectedIncident || recommendations.length === 0) {
      setSelectedRoutes([]);
      return;
    }
    let cancelled = false;
    setRoutesLoading(true);
    const top = recommendations.slice(0, 5);
    Promise.all(
      top.map((rec) =>
        getRoute(
          { lat: selectedIncident.latitude, lng: selectedIncident.longitude },
          { lat: rec.latitude, lng: rec.longitude },
        )
      ),
    ).then((routes) => {
      if (!cancelled) {
        setSelectedRoutes(routes);
        setRoutesLoading(false);
      }
    }).catch(() => {
      if (!cancelled) setRoutesLoading(false);
    });
    return () => { cancelled = true; };
  }, [selectedIncident, recommendations]);

  // ── Fetch route for selected assigned resource ─────────────────────

  useEffect(() => {
    if (!selectedAssignmentId || !selectedIncident) {
      setDispatchedRoute(null);
      return;
    }
    const assignment = assignedResources.find(a => a.id === selectedAssignmentId);
    if (!assignment) {
      setDispatchedRoute(null);
      return;
    }
    // Need lat/lng for the resource origin
    const resourceLat = assignment.resource.latitude;
    const resourceLng = assignment.resource.longitude;
    if (resourceLat == null || resourceLng == null) {
      setDispatchedRoute(null);
      return;
    }
    let cancelled = false;
    setDispatchedRouteLoading(true);
    getRoute(
      { lat: resourceLat, lng: resourceLng },
      { lat: selectedIncident.latitude, lng: selectedIncident.longitude },
    ).then((route) => {
      if (!cancelled) {
        setDispatchedRoute(route);
        setDispatchedRouteLoading(false);
      }
    }).catch(() => {
      if (!cancelled) {
        setDispatchedRoute(null);
        setDispatchedRouteLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [selectedAssignmentId, selectedIncident, assignedResources]);

  // ── Center map on selected assigned resource ─────────────────────
  useEffect(() => {
    if (!selectedAssignmentId || !selectedIncident) return;
    const assignment = assignedResources.find(a => a.id === selectedAssignmentId);
    if (!assignment) return;
    const resourceLat = assignment.resource.latitude;
    const resourceLng = assignment.resource.longitude;
    if (resourceLat == null || resourceLng == null) return;
    // Fit map to show both resource and incident
    const midLat = (resourceLat + selectedIncident.latitude) / 2;
    const midLng = (resourceLng + selectedIncident.longitude) / 2;
    setMapCenter([midLat, midLng]);
    setMapZoom(13);
  }, [selectedAssignmentId, selectedIncident, assignedResources]);

  const hasActiveFilters = Object.values(filters).some((v) => v !== '');

  // ── Resource counts for legend ────────────────────────────────────

  const resourceCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    DEMO_RESOURCES.forEach((r) => {
      counts[r.type] = (counts[r.type] || 0) + 1;
    });
    return counts;
  }, []);

  const incidentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    incidents.forEach((i) => {
      counts[i.severity] = (counts[i.severity] || 0) + 1;
    });
    return counts;
  }, [incidents]);

  // ── Render ─────────────────────────────────────────────────────────

  return (
    <div className={styles.mapPage}>
      <div className={styles.mapContainer}>
        {/* Loading overlay */}
        {isLoading && (
          <div className={styles.loadingOverlay}>
            <Loader2 size={28} className={styles.loadingSpinner} />
            <span>Loading incident data...</span>
          </div>
        )}

        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          className={styles.leafletMap}
          zoomControl={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapViewController center={mapCenter} zoom={mapZoom} />

          {/* Resource Markers */}
          {filteredResources.map((res) => {
            const cfg = RESOURCE_TYPE_CONFIG[res.type];
            const isRecommended = selectedIncident && recommendedIds.has(res.id);
            const icon = isRecommended
              ? makeRecommendedIcon(cfg.color)
              : makeResourceIcon(cfg.color, res.type);
            return (
              <Marker
                key={res.id}
                position={[res.latitude, res.longitude]}
                icon={icon}
                eventHandlers={{
                  click: () => handleResourceClick(res),
                }}
              >
                <Popup>
                  <div className={styles.popupCard}>
                    <div className={styles.popupHeader} style={{ borderLeftColor: cfg.color }}>
                      <div className={styles.popupIcon} style={{ background: `${cfg.color}20`, color: cfg.color }}>
                        <cfg.icon size={14} />
                      </div>
                      <div>
                        <div className={styles.popupName}>{res.name}</div>
                        <div className={styles.popupType}>{cfg.label}</div>
                      </div>
                    </div>
                    <div className={styles.popupBody}>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>Status</span>
                        <span className={`${styles.popupStatus} ${res.status === 'AVAILABLE' ? styles.popupStatusGood : res.status === 'BUSY' ? styles.popupStatusWarn : ''}`}>{res.status}</span>
                      </div>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>Area</span>
                        <span className={styles.popupValue}>{res.area}</span>
                      </div>
                      {res.capacity && (
                        <div className={styles.popupRow}>
                          <span className={styles.popupLabel}>Capacity</span>
                          <span className={styles.popupValue}>{res.capacity}</span>
                        </div>
                      )}
                      {selectedIncident && isRecommended && (
                        <div className={styles.popupRecommended}>
                          ★ Recommended for selected incident
                        </div>
                      )}
                      {selectedIncident && !isRecommended && (
                        <div className={styles.popupDistance}>
                          {formatDistance(haversineDistance(
                            selectedIncident.latitude, selectedIncident.longitude,
                            res.latitude, res.longitude
                          ))} from incident
                        </div>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Incident Markers */}
          {filteredIncidents.map((inc) => (
            <Marker
              key={inc.id}
              position={[inc.latitude, inc.longitude]}
              icon={SEVERITY_ICONS[inc.severity] || SEVERITY_ICONS.MEDIUM}
              eventHandlers={{
                click: () => handleIncidentClick(inc),
              }}
            >
              <Popup>
                <div className={styles.popupCard}>
                  <div className={styles.popupHeader} style={{ borderLeftColor: SEVERITY_COLORS[inc.severity] }}>
                    <div className={styles.popupIcon} style={{ background: `${SEVERITY_COLORS[inc.severity]}20`, color: SEVERITY_COLORS[inc.severity] }}>
                      <AlertTriangle size={14} />
                    </div>
                    <div>
                      <div className={styles.popupTracking}>{inc.trackingNumber}</div>
                      <div className={styles.popupType}>{TYPE_CONFIG[inc.incidentType]?.label}</div>
                    </div>
                  </div>
                  <div className={styles.popupBody}>
                    <div className={styles.popupRow}>
                      <span className={styles.popupLabel}>Severity</span>
                      <span className={`${styles.popupBadge} ${styles[`sev${inc.severity}`]}`}>{inc.severity}</span>
                    </div>
                    <div className={styles.popupRow}>
                      <span className={styles.popupLabel}>Status</span>
                      <span className={`${styles.popupBadge} ${styles[`sts${inc.status}`]}`}>{inc.status.replace('_', ' ')}</span>
                    </div>
                    <div className={styles.popupRow}>
                      <span className={styles.popupLabel}>Casualties</span>
                      <span className={styles.popupValue}>{inc.casualtyCount}{inc.unconsciousCount > 0 ? ` (${inc.unconsciousCount} unconscious)` : ''}</span>
                    </div>
                    <div className={styles.popupRow}>
                      <span className={styles.popupLabel}>Location</span>
                      <span className={styles.popupValue}>{inc.locationDescription}</span>
                    </div>
                    <div className={styles.popupRow}>
                      <span className={styles.popupLabel}>Triage</span>
                      <span className={styles.popupValue}>{inc.triageScore}/100 — {inc.priority}</span>
                    </div>
                    <button className={styles.popupViewBtn} onClick={() => handleIncidentClick(inc)}>
                      <Eye size={12} /> View Full Details
                    </button>
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* ── Moving Resource Markers ─────────────────────────────── */}           {movements.filter(m => m.moving).map((m) => {
            const cfg = RESOURCE_TYPE_CONFIG[m.resourceType as ResourceType];
            const color = cfg?.color || '#64748b';
            const icon = makeMovingResourceIcon(color, m.resourceType, m.movementPhase);
            const phaseLabel = m.movementPhase === 'TO_HOSPITAL' ? 'Transporting' : 'En Route';
            const etaMin = Math.round(m.eta / 60);
            const distKm = m.distanceRemaining.toFixed(1);
            return (
              <Marker
                key={`movement-${m.assignmentId}`}
                position={[m.currentLat, m.currentLng]}
                icon={icon}
              >
                <Popup>
                  <div className={styles.popupCard}>
                    <div className={styles.popupHeader} style={{ borderLeftColor: color }}>
                      <div className={styles.popupIcon} style={{ background: `${color}20`, color }}>
                        <Zap size={14} />
                      </div>
                      <div>
                        <div className={styles.popupName}>{m.resourceName}</div>
                        <div className={styles.popupType}>{m.callSign} — {m.resourceType.replace('_', ' ')}</div>
                      </div>
                    </div>
                    <div className={styles.popupBody}>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>Status</span>
                        <span className={`${styles.popupBadge} ${styles['stsEN_ROUTE']}`}>{m.lifecycleStatus.replace(/_/g, ' ')}</span>
                      </div>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>Phase</span>
                        <span className={styles.popupValue}>{phaseLabel}</span>
                      </div>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>Distance</span>
                        <span className={styles.popupValue}>{distKm} km remaining</span>
                      </div>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>ETA</span>
                        <span className={styles.popupValue}>{etaMin < 1 ? '<1 min' : `${etaMin} min`} (simulated)</span>
                      </div>
                      <div className={styles.popupRow}>
                        <span className={styles.popupLabel}>Speed</span>
                        <span className={styles.popupValue}>{m.movementSpeed} km/h (simulated)</span>
                      </div>
                      <div style={{ marginTop: '0.3rem', fontSize: '0.65rem', color: '#94a3b8', fontStyle: 'italic' }}>
                        ⚡ Simulated responder movement
                      </div>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* ── Movement Route Lines ────────────────────────────────── */}           {movements.filter(m => m.moving).map((m) => {
            const cfg = RESOURCE_TYPE_CONFIG[m.resourceType as ResourceType];
            const color = cfg?.color || '#64748b';
            // Draw route from current position to destination
            const positions: [number, number][] = [
              [m.currentLat, m.currentLng],
              [m.destLat, m.destLng],
            ];
            return (
              <Polyline
                key={`movement-route-${m.assignmentId}`}
                positions={positions}
                pathOptions={{
                  color,
                  weight: 3,
                  opacity: 0.9,
                  dashArray: '8 6',
                }}
              />
            );
          })}

          {/* Real road routes from selected incident to recommended resources */}
          {selectedIncident && recommendations.slice(0, 5).map((rec, idx) => {
            // Only show route for the selected resource (or all if none selected)
            if (selectedResourceId && rec.id !== selectedResourceId) return null;
            const route = selectedRoutes[idx];
            const cfg = RESOURCE_TYPE_CONFIG[rec.type];
            const isSelected = selectedResourceId === rec.id;
            // Only render real road routes — never draw fake straight lines
            if (!route?.isRealRoute || route.coordinates.length === 0) return null;
            return (
              <Polyline
                key={`line-${rec.id}`}
                positions={route.coordinates}
                pathOptions={{
                  color: cfg?.color || '#3b82f6',
                  weight: isSelected ? 4 : 3,
                  opacity: isSelected ? 1 : 0.8,
                }}
              />
            );
          })}

          {/* ── Dispatched Resource Route ────────────────────────────── */}
          {selectedAssignmentId && selectedIncident && (() => {
            const assignment = assignedResources.find(a => a.id === selectedAssignmentId);
            if (!assignment) return null;
            const resourceLat = assignment.resource.latitude;
            const resourceLng = assignment.resource.longitude;
            if (resourceLat == null || resourceLng == null) return null;
            const cfg = RESOURCE_TYPE_CONFIG[assignment.resource.type as ResourceType];
            const color = cfg?.color || '#3b82f6';
            const hasRealRoute = dispatchedRoute?.isRealRoute === true;

            return (
              <>
                {/* Resource origin marker */}
                <Marker
                  key={`assigned-origin-${assignment.id}`}
                  position={[resourceLat, resourceLng]}
                  icon={makeRecommendedIcon(color)}
                >
                  <Popup>
                    <div className={styles.popupCard}>
                      <div className={styles.popupHeader} style={{ borderLeftColor: color }}>
                        <div className={styles.popupIcon} style={{ background: `${color}20`, color }}>
                          <Truck size={14} />
                        </div>
                        <div>
                          <div className={styles.popupName}>{assignment.resource.name}</div>
                          <div className={styles.popupType}>{assignment.resource.callSign} — {assignment.resource.type.replace('_', ' ')}</div>
                        </div>
                      </div>
                      <div className={styles.popupBody}>
                        <div className={styles.popupRow}>
                          <span className={styles.popupLabel}>Status</span>
                          <span className={`${styles.popupBadge} ${styles[`sts${assignment.status === 'ACTIVE' ? 'EN_ROUTE' : 'RESOLVED'}`]}`}>{assignment.status}</span>
                        </div>
                        {hasRealRoute && dispatchedRoute && (
                          <>
                            <div className={styles.popupRow}>
                              <span className={styles.popupLabel}>Distance</span>
                              <span className={styles.popupValue}>{dispatchedRoute.distanceFormatted} (road route)</span>
                            </div>
                            <div className={styles.popupRow}>
                              <span className={styles.popupLabel}>ETA</span>
                              <span className={styles.popupValue}>{dispatchedRoute.durationFormatted}</span>
                            </div>
                          </>
                        )}
                        {dispatchedRouteLoading && (
                          <div className={styles.popupRow}>
                            <span className={styles.popupLabel}>Route</span>
                            <span className={styles.popupValue}>Calculating...</span>
                          </div>
                        )}
                        {!dispatchedRouteLoading && !hasRealRoute && (
                          <div className={styles.popupRow}>
                            <span className={styles.popupLabel}>Route</span>
                            <span className={styles.popupValue} style={{ color: '#f59e0b' }}>Route unavailable</span>
                          </div>
                        )}
                        {assignment.lifecycle && (
                          <div className={styles.popupRow}>
                            <span className={styles.popupLabel}>Lifecycle</span>
                            <span className={styles.popupValue}>{assignment.lifecycle.currentStepLabel}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Popup>
                </Marker>

                {/* Route polyline — only render real road routes, never draw fake straight lines */}
                {hasRealRoute && dispatchedRoute && (
                  <Polyline
                    key={`assigned-route-${assignment.id}`}
                    positions={dispatchedRoute.coordinates}
                    pathOptions={{
                      color,
                      weight: 5,
                      opacity: 1,
                    }}
                  />
                )}
              </>
            );
          })()}
        </MapContainer>

        {/* ── Controls Panel ────────────────────────────────────────── */}
        <div className={styles.controlsPanel}>
          <div className={styles.controlsHeader}>
            <span className={styles.controlsTitle}><Filter size={13} /> Controls</span>
            <div className={styles.controlsActions}>
              <button
                className={`${styles.controlBtn} ${showFilters ? styles.active : ''}`}
                onClick={() => setShowFilters(!showFilters)}
                title="Toggle filters"
              >
                <Filter size={11} />
              </button>
              {hasActiveFilters && (
                <button className={styles.controlBtn} onClick={handleClearFilters} title="Clear all filters">
                  <RotateCcw size={11} />
                </button>
              )}
              <button className={styles.controlBtn} onClick={handleResetView} title="Reset map view">
                <MapPin size={11} />
              </button>
            </div>
          </div>

          <input
            type="text"
            placeholder="Search tracking #, location..."
            className={styles.controlSearch}
            value={filters.search}
            onChange={(e) => handleFilterChange('search', e.target.value)}
          />

          {showFilters && (
            <>
              {/* Incident Type */}
              <div className={styles.filterGroup}>
                <div className={styles.filterLabel}>Incident Type</div>
                <div className={styles.filterChips}>
                  <button
                    className={`${styles.filterChip} ${!filters.incidentType ? styles.selected : ''}`}
                    onClick={() => handleFilterChange('incidentType', '')}
                  >All</button>
                  {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                    <button
                      key={key}
                      className={`${styles.filterChip} ${filters.incidentType === key ? styles.selected : ''}`}
                      onClick={() => handleFilterChange('incidentType', filters.incidentType === key ? '' : key)}
                    >{cfg.label}</button>
                  ))}
                </div>
              </div>

              {/* Severity */}
              <div className={styles.filterGroup}>
                <div className={styles.filterLabel}>Severity</div>
                <div className={styles.filterChips}>
                  {['', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((s) => (
                    <button
                      key={s || 'all'}
                      className={`${styles.filterChip} ${s ? styles[`sev${s}`] : ''} ${filters.severity === s ? styles.selected : ''}`}
                      onClick={() => handleFilterChange('severity', filters.severity === s ? '' : s)}
                    >{s || 'All'}</button>
                  ))}
                </div>
              </div>

              {/* Status */}
              <div className={styles.filterGroup}>
                <div className={styles.filterLabel}>Status</div>
                <div className={styles.filterChips}>
                  <button
                    className={`${styles.filterChip} ${!filters.status ? styles.selected : ''}`}
                    onClick={() => handleFilterChange('status', '')}
                  >All</button>
                  {['REPORTED', 'TRIAGED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESOLVED', 'CANCELLED'].map((s) => (
                    <button
                      key={s}
                      className={`${styles.filterChip} ${filters.status === s ? styles.selected : ''}`}
                      onClick={() => handleFilterChange('status', filters.status === s ? '' : s)}
                    >{s.replace('_', ' ')}</button>
                  ))}
                </div>
              </div>

              {/* Resource Type */}
              <div className={styles.filterGroup}>
                <div className={styles.filterLabel}>Resource Type</div>
                <div className={styles.filterChips}>
                  <button
                    className={`${styles.filterChip} ${!filters.resourceType ? styles.selected : ''}`}
                    onClick={() => handleFilterChange('resourceType', '')}
                  >All</button>
                  {Object.entries(RESOURCE_TYPE_CONFIG).map(([key, cfg]) => (
                    <button
                      key={key}
                      className={`${styles.filterChip} ${filters.resourceType === key ? styles.selected : ''}`}
                      onClick={() => handleFilterChange('resourceType', filters.resourceType === key ? '' : key)}
                    >{cfg.label}</button>
                  ))}
                </div>
              </div>

              {/* Resource Availability */}
              <div className={styles.filterGroup}>
                <div className={styles.filterLabel}>Availability</div>
                <div className={styles.filterChips}>
                  <button
                    className={`${styles.filterChip} ${!filters.resourceStatus ? styles.selected : ''}`}
                    onClick={() => handleFilterChange('resourceStatus', '')}
                  >All</button>
                  {['AVAILABLE', 'BUSY', 'MAINTENANCE', 'OFFLINE'].map((s) => (
                    <button
                      key={s}
                      className={`${styles.filterChip} ${filters.resourceStatus === s ? styles.selected : ''}`}
                      onClick={() => handleFilterChange('resourceStatus', filters.resourceStatus === s ? '' : s)}
                    >{s}</button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* ── Legend ─────────────────────────────────────────────────── */}
        <div className={styles.legendPanel}>
          <div className={styles.legendHeader}>
            <span className={styles.legendTitle}>Legend</span>
            <button
              className={`${styles.legendToggle} ${showLegend ? '' : styles.legendCollapsed}`}
              onClick={() => setShowLegend(!showLegend)}
            >
              {showLegend ? '−' : '+'}
            </button>
          </div>
          {showLegend && (
            <>
              {/* Incidents */}
              <div className={styles.legendSection}>
                <div className={styles.legendSectionTitle}>Incidents ({incidents.length})</div>
                {Object.entries(SEVERITY_COLORS).map(([sev, color]) => (
                  <div key={sev} className={styles.legendItem}>
                    <div className={styles.legendIncidentDot} style={{ background: color }} />
                    <span>{sev}</span>
                    {incidentCounts[sev] ? <span className={styles.legendCount}>{incidentCounts[sev]}</span> : null}
                  </div>
                ))}
              </div>
              {/* Resources */}
              <div className={styles.legendSection}>
                <div className={styles.legendSectionTitle}>Resources ({DEMO_RESOURCES.length})</div>
                {Object.entries(RESOURCE_TYPE_CONFIG).map(([key, cfg]) => (
                  <div key={key} className={styles.legendItem}>
                    <div className={styles.legendResourceDot} style={{ background: cfg.color, borderRadius: (key === 'HOSPITAL' || key === 'BLOOD_BANK') ? '2px' : '50%' }} />
                    <span>{cfg.label}</span>
                    {resourceCounts[key] ? <span className={styles.legendCount}>{resourceCounts[key]}</span> : null}
                  </div>
                ))}
              </div>
              {/* Recommended */}
              <div className={styles.legendSection}>
                <div className={styles.legendItem}>
                  <div className={styles.legendRecommended} />
                  <span>Recommended</span>
                </div>
                <div className={styles.legendItem}>
                  <div className={styles.legendLine} />
                  <span>Distance line</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* ── Demo Badge ────────────────────────────────────────────── */}
        <div className={styles.demoBadge}>DEMO DATA — Mysuru, Karnataka</div>

        {/* ── Map Stats ─────────────────────────────────────────────── */}
        <div className={styles.mapStats}>
          <span className={styles.mapStat}>
            <AlertTriangle size={11} /> {incidents.length} incidents
          </span>
          <span className={styles.mapStat}>
            <MapPin size={11} /> {DEMO_RESOURCES.length} resources
          </span>
        </div>

        {/* ── Current Location Button ───────────────────────────────── */}
        <button
          className={styles.locationBtn}
          onClick={handleUseMyLocation}
          disabled={geoStatus === 'loading'}
        >
          {geoStatus === 'loading' ? (
            <><Loader2 size={14} className={styles.loadingSpinner} /> Locating...</>
          ) : (
            <><Crosshair size={14} /> My Location</>
          )}
        </button>

        {/* ── Detail Panel (right side) ─────────────────────────────── */}
        {selectedIncident && (
          <div className={styles.detailPanel} ref={detailRef}>
            <div className={styles.detailHeader}>
              <div className={styles.detailHeaderLeft}>
                <span className={`${styles.detailSeverityDot}`} style={{ background: SEVERITY_COLORS[selectedIncident.severity] }} />
                <h3>Incident Details</h3>
              </div>
              <div className={styles.detailHeaderActions}>
                <button className={styles.centerBtn} onClick={handleCenterOnIncident} title="Center on incident">
                  <Navigation size={14} />
                </button>
                <button className={styles.closeBtn} onClick={() => setSelectedIncident(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className={styles.detailBody}>
              {/* Tracking */}
              <div className={styles.incidentTracking}>
                <span className={styles.incidentTrackingLabel}>Tracking Number</span>
                <span className={styles.incidentTrackingValue}>{selectedIncident.trackingNumber}</span>
              </div>

              {/* Type + Severity */}
              <div className={styles.detailRow}>
                <div className={styles.detailField}>
                  <span className={styles.detailFieldLabel}>Type</span>
                  <span className={styles.detailFieldValue}>
                    {TYPE_CONFIG[selectedIncident.incidentType]?.label}
                  </span>
                </div>
                <div className={styles.detailField}>
                  <span className={styles.detailFieldLabel}>Severity</span>
                  <span className={`${styles.sevBadge} ${styles[`sev${selectedIncident.severity}`]}`}>
                    {selectedIncident.severity}
                  </span>
                </div>
              </div>

              {/* Status + Priority */}
              <div className={styles.detailRow}>
                <div className={styles.detailField}>
                  <span className={styles.detailFieldLabel}>Status</span>
                  <span className={`${styles.statusBadge} ${styles[`sts${selectedIncident.status}`]}`}>
                    {selectedIncident.status.replace('_', ' ')}
                  </span>
                </div>
                <div className={styles.detailField}>
                  <span className={styles.detailFieldLabel}>Priority</span>
                  <span className={styles.detailFieldValue}>{selectedIncident.priority}</span>
                </div>
              </div>

              {/* Status — driven by resource lifecycle, not manual buttons */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><Radio size={13} /> Incident Status</span>
                <p className={styles.detailText}>
                  Status is synchronized with resource lifecycle. Advance resources in the Command Center to progress the incident.
                </p>
              </div>

              {/* Location */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><MapPin size={13} /> Location</span>
                <p className={styles.detailText}>{selectedIncident.locationDescription}</p>
                <div className={styles.detailCoords}>
                  <span>Lat: {selectedIncident.latitude.toFixed(6)}</span>
                  <span>Lng: {selectedIncident.longitude.toFixed(6)}</span>
                </div>
              </div>

              {/* Chief Complaint */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><Stethoscope size={13} /> Chief Complaint</span>
                <p className={styles.detailText}>{selectedIncident.chiefComplaint}</p>
              </div>

              {/* Casualties */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><HeartPulse size={13} /> Casualties</span>
                <div className={styles.detailRow}>
                  <div className={styles.detailField}>
                    <span className={styles.detailFieldLabel}>Total</span>
                    <span className={styles.detailFieldValue}>{selectedIncident.casualtyCount}</span>
                  </div>
                  <div className={styles.detailField}>
                    <span className={styles.detailFieldLabel}>Unconscious</span>
                    <span className={styles.detailFieldValue}>{selectedIncident.unconsciousCount}</span>
                  </div>
                </div>
              </div>

              {/* Indicators */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><AlertTriangle size={13} /> Indicators</span>
                <div className={styles.indicatorGrid}>
                  <IndicatorChip icon={Flame} label="Fire" active={selectedIncident.hasFire} color="#ef4444" />
                  <IndicatorChip icon={Radiation} label="Hazmat" active={selectedIncident.hasHazmat} color="#a855f7" />
                  <IndicatorChip icon={HeartPulse} label="Trauma" active={selectedIncident.hasTrauma} color="#3b82f6" />
                  <IndicatorChip icon={Car} label="Road Block" active={selectedIncident.hasRoadBlockage} color="#f59e0b" />
                </div>
              </div>

              {/* Triage */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><Eye size={13} /> Triage Assessment</span>
                <div className={styles.triageBar}>
                  <div className={styles.triageTrack}>
                    <div className={styles.triageFill} style={{ width: `${selectedIncident.triageScore}%` }} />
                  </div>
                  <span className={styles.triageScore}>{selectedIncident.triageScore}/100</span>
                </div>
                <p className={styles.triageReasoning}>
                  {selectedIncident.triageReasoning}
                </p>
              </div>

              {/* Notes */}
              {selectedIncident.notes && (
                <div className={styles.detailSection}>
                  <span className={styles.detailSectionTitle}><AlertCircle size={13} /> Notes</span>
                  <p className={styles.detailText}>{selectedIncident.notes}</p>
                </div>
              )}

              {/* Recommended Resources */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><Siren size={13} /> Recommended Resources</span>
                <div className={styles.recSummary}>
                  Recommended based on{' '}
                  <strong>{selectedIncident.incidentType.replace(/_/g, ' ').toLowerCase()}</strong>{' '}
                  ({selectedIncident.severity}), resource availability, and geographic proximity.
                </div>
                {routesLoading && (
                  <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.5rem' }}>
                    <Loader2 size={12} className={styles.loadingSpinner} /> Calculating road routes...
                  </div>
                )}
                <div className={styles.recList}>
                  {recommendations.slice(0, 5).map((rec, idx) => {
                    const cfg = RESOURCE_TYPE_CONFIG[rec.type];
                    const Icon = cfg?.icon ?? MapPin;
                    const isSelected = selectedResourceId === rec.id;
                    return (
                      <div
                        key={rec.id}
                        className={`${styles.recItem} ${isSelected ? styles.recItemSelected : ''}`}
                        onClick={() => handleRecommendedResourceClick(rec.id, rec.latitude, rec.longitude)}
                      >
                        <div className={styles.recIcon} style={{ background: `${cfg.color}18`, color: cfg.color }}>
                          <Icon size={14} />
                        </div>
                        <div className={styles.recContent}>
                          <div className={styles.recItemHeader}>
                            <span className={styles.recItemName}>{rec.name}</span>
                            <span className={styles.recDistance}>{formatDistance(rec.distance)}</span>
                          </div>
                          <div className={styles.recMeta}>
                            <span className={styles.recItemType}>{cfg.label}</span>
                            <span className={`${styles.recStatus} ${rec.status === 'AVAILABLE' ? styles.recStatusAvail : styles.recStatusBusy}`}>
                              {rec.status}
                            </span>
                          </div>
                          {selectedRoutes[idx] && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.75rem', color: selectedRoutes[idx].isRealRoute ? '#4ade80' : '#64748b', marginTop: '0.3rem' }}>
                              🚗 {selectedRoutes[idx].distanceFormatted} — {selectedRoutes[idx].durationFormatted}{selectedRoutes[idx].isRealRoute ? ' (road route)' : ' (estimate)'}
                            </div>
                          )}
                          <div className={styles.recReason}>{rec.reason}</div>
                        </div>
                      </div>
                    );
                  })}
                  {recommendations.length === 0 && (
                    <div className={styles.recEmpty}>
                      <AlertCircle size={16} />
                      <span>No matching resources within range.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Timestamp */}
              <div className={styles.detailSection}>
                <span className={styles.detailSectionTitle}><Clock size={13} /> Timeline</span>
                <div className={styles.timelineItem}>
                  <span className={styles.timelineDot} style={{ background: '#3b82f6' }} />
                  <div>
                    <span className={styles.timelineLabel}>Reported</span>
                    <span className={styles.timelineTime}>{new Date(selectedIncident.reportedTimestamp).toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Indicator Chip ─────────────────────────────────────────────────────────

function IndicatorChip({ icon: Icon, label, active, color }: {
  icon: typeof Flame;
  label: string;
  active: boolean;
  color: string;
}) {
  return (
    <div
      className={styles.indicatorChip}
      style={active ? { background: `${color}18`, borderColor: `${color}50`, color } : undefined}
    >
      <Icon size={12} />
      <span>{label}</span>
    </div>
  );
}
