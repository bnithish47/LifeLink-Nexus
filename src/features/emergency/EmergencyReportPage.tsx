import { useState, useCallback, useEffect, useRef, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  Siren,
  Flame,
  HeartPulse,
  Radiation,
  Building,
  Car,
  MapPin,
  Crosshair,
  Stethoscope,
  CheckCircle2,
  FileText,
  Truck,
  Clock,
  User,
  Zap,
  Brain,
  Navigation,
  Info,
  LayoutGrid,
  CircleDot,
} from 'lucide-react';
import { AppShell } from '../../shared/components/AppShell';
import { useAuthStore } from '../../store/authStore';
import {
  createIncident,
  ApiError,
  type IncidentType,
  type CreateIncidentResponse,
} from '../../api/incidentApi';
import {
  getRecommendations,
  formatDistance,
  type ScoredResource,
  type GeoResource,
} from '../../shared/geoUtils';
import { listResources, type Resource } from '../../api/resourceApi';
import { getRoute } from '../../shared/routingService';
import { DEMO_LOCATIONS, DEMO_RESOURCES, type DemoLocation } from '../../shared/demoData';
import {
  STATUS_META,
  RESOURCE_TYPE_LABELS,
  RESOURCE_TYPE_ICONS,
  isCompleteStatus,
  isActiveStatus,
  getWorkflowProgress,
  getRandomBloodGroup,
  getRandomUnits,
} from '../../shared/resourceResponse';
import {
  getSimulationState,
  advanceResource,
  dispatchAllResources,
  getSimulationTimeline,
  initializeSimulation,
  type SimulationState,
  type TimelineEvent as ApiTimelineEvent,
} from '../../api/simulationApi';
import styles from './EmergencyReportPage.module.css';

// ── Leaflet Marker Icon Fix ──────────────────────────────────────────────

const emergencyIcon = L.divIcon({
  className: 'emergency-marker',
  html: `<div style="width:28px;height:28px;background:linear-gradient(135deg,#ef4444,#dc2626);border:3px solid white;border-radius:50%;box-shadow:0 2px 12px rgba(239,68,68,0.5);display:grid;place-items:center;"><div style="width:8px;height:8px;background:white;border-radius:50%;"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

// ── Incident Type Configuration ─────────────────────────────────────────

const INCIDENT_TYPES: { value: IncidentType; label: string; icon: typeof Siren; description: string }[] = [
  { value: 'ROAD_ACCIDENT', label: 'Road Accident', icon: Car, description: 'Vehicle collision, crash, or road incident' },
  { value: 'FIRE_EXPLOSION', label: 'Fire / Explosion', icon: Flame, description: 'Building fire, blaze, or explosion' },
  { value: 'MEDICAL_EMERGENCY', label: 'Medical Emergency', icon: HeartPulse, description: 'Heart attack, stroke, injury, or medical crisis' },
  { value: 'HAZMAT_SPILL', label: 'Hazmat Spill', icon: Radiation, description: 'Chemical spill, gas leak, or toxic exposure' },
  { value: 'STRUCTURAL_COLLAPSE', label: 'Structural Collapse', icon: Building, description: 'Building collapse, cave-in, or structural failure' },
];

const INDICATORS = [
  { key: 'hasFire' as const, label: 'Active Fire', icon: Flame },
  { key: 'hasHazmat' as const, label: 'Hazardous Material', icon: Radiation },
  { key: 'hasTrauma' as const, label: 'Trauma Injuries', icon: HeartPulse },
  { key: 'hasRoadBlockage' as const, label: 'Road Blockage', icon: Car },
];

const SEVERITY_STYLES: Record<string, { color: string; bg: string; border: string }> = {
  CRITICAL: { color: '#f87171', bg: 'rgba(239,68,68,0.15)', border: 'rgba(239,68,68,0.3)' },
  HIGH: { color: '#fb923c', bg: 'rgba(249,115,22,0.15)', border: 'rgba(249,115,22,0.3)' },
  MEDIUM: { color: '#fbbf24', bg: 'rgba(251,191,36,0.15)', border: 'rgba(251,191,36,0.3)' },
  LOW: { color: '#4ade80', bg: 'rgba(34,197,94,0.15)', border: 'rgba(34,197,94,0.3)' },
};

const STATUS_STYLES: Record<string, { color: string; bg: string; border: string }> = {
  TRIAGED: { color: '#fbbf24', bg: 'rgba(251,191,36,0.12)', border: 'rgba(251,191,36,0.25)' },
  REPORTED: { color: '#60a5fa', bg: 'rgba(59,130,246,0.12)', border: 'rgba(59,130,246,0.25)' },
  DISPATCHED: { color: '#a78bfa', bg: 'rgba(139,92,246,0.12)', border: 'rgba(139,92,246,0.25)' },
  EN_ROUTE: { color: '#38bdf8', bg: 'rgba(56,189,248,0.12)', border: 'rgba(56,189,248,0.25)' },
  ARRIVED: { color: '#34d399', bg: 'rgba(52,211,153,0.12)', border: 'rgba(52,211,153,0.25)' },
  RESOLVED: { color: '#4ade80', bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.25)' },
  CANCELLED: { color: '#94a3b8', bg: 'rgba(148,163,184,0.12)', border: 'rgba(148,163,184,0.25)' },
};

// ── Form State ──────────────────────────────────────────────────────────

interface FormData {
  incidentType: IncidentType | '';
  latitude: string;
  longitude: string;
  locationDescription: string;
  chiefComplaint: string;
  casualtyCount: string;
  unconsciousCount: string;
  hasFire: boolean;
  hasHazmat: boolean;
  hasTrauma: boolean;
  hasRoadBlockage: boolean;
  notes: string;
}

const INITIAL_FORM: FormData = {
  incidentType: '',
  latitude: '',
  longitude: '',
  locationDescription: '',
  chiefComplaint: '',
  casualtyCount: '0',
  unconsciousCount: '0',
  hasFire: false,
  hasHazmat: false,
  hasTrauma: false,
  hasRoadBlockage: false,
  notes: '',
};

// ── Map Click Handler ───────────────────────────────────────────────────

type MapClickHandlerProps = {
  onLocationSelect: (lat: number, lng: number) => void;
};

function MapClickHandler({ onLocationSelect }: MapClickHandlerProps) {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

// ── Map Center Updater ──────────────────────────────────────────────────

type CenterUpdaterProps = {
  center: [number, number];
};

function CenterUpdater({ center }: CenterUpdaterProps) {
  const map = useMapEvents({});
  map.flyTo(center, 14, { duration: 1 });
  return null;
}

// ── Full result state type ──────────────────────────────────────────────

interface SubmissionResult {
  incidentId: string;
  trackingNumber: string;
  incidentType: string;
  status: string;
  severity: string;
  priority: string;
  triageScore: number;
  triageReasoning: string;
  recommendedResources: string[];
  latitude: number;
  longitude: number;
  locationDescription: string;
  chiefComplaint: string;
  casualtyCount: number;
  unconsciousCount: number;
  reportedTimestamp: string;
  assignedResource?: { id: string; name: string; type: string; status: string } | null;
  assignedHospital?: { id: string; name: string; address: string } | null;
}

// ── Component ───────────────────────────────────────────────────────────

const RESULT_STORAGE_KEY = 'lifelink_emergency_result';

export function EmergencyReportPage() {
  const { user } = useAuthStore();
  const isDispatcher = user && ['DISPATCHER', 'ADMIN', 'RESPONDER'].includes(user.role);

  const [form, setForm] = useState<FormData>(INITIAL_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<SubmissionResult | null>(null);

  // ── Location state ──────────────────────────────────────────────────
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([12.3118, 76.6527]);
  const [selectedPosition, setSelectedPosition] = useState<[number, number] | null>(null);
  const [selectedDemoLocation, setSelectedDemoLocation] = useState<DemoLocation | null>(null);
  const [locationSource, setLocationSource] = useState<'GPS' | 'manual' | 'demo'>('manual');

  // ── Resource recommendation state ──────────────────────────────────
  const [recommendationSummary, setRecommendationSummary] = useState<string | null>(null);
  const [dbResources, setDbResources] = useState<Resource[]>([]);
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string; isReal: boolean } | null>(null);

  // ── Response simulation state (backend-backed) ──────────────────────
  const [simState, setSimState] = useState<SimulationState | null>(null);
  const [simTimeline, setSimTimeline] = useState<ApiTimelineEvent[]>([]);
  const [responseError, setResponseError] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState<string | null>(null); // resourceType currently advancing

  // Load simulation state and timeline
  const loadSimState = useCallback(async (incidentId: string) => {
    try {
      const [state, events] = await Promise.all([
        getSimulationState(incidentId),
        getSimulationTimeline(incidentId),
      ]);
      setSimState(state);
      setSimTimeline(events);
    } catch {
      // Simulation endpoints might not be available yet
    }
  }, []);

  // Advance a resource to next step
  const handleAdvanceResource = useCallback(async (resourceType: string) => {
    if (!result?.incidentId) return;
    setAdvancing(resourceType);
    setResponseError(null);
    try {
      await advanceResource(result.incidentId, resourceType);
      await loadSimState(result.incidentId);
    } catch (err) {
      setResponseError(err instanceof ApiError ? err.message : 'Failed to advance resource.');
    } finally {
      setAdvancing(null);
    }
  }, [result, loadSimState]);

  // Dispatch all pending resources
  const handleDispatchAll = useCallback(async () => {
    if (!result?.incidentId) return;
    setAdvancing('ALL');
    setResponseError(null);
    try {
      await dispatchAllResources(result.incidentId);
      await loadSimState(result.incidentId);
    } catch (err) {
      setResponseError(err instanceof ApiError ? err.message : 'Failed to dispatch resources.');
    } finally {
      setAdvancing(null);
    }
  }, [result, loadSimState]);

  // Initialize simulation on backend
  const handleInitializeSim = useCallback(async (incidentId: string, requiredResources: string[]) => {
    try {
      await initializeSimulation(incidentId, requiredResources);
      await loadSimState(incidentId);
    } catch {
      // Simulation endpoints might not be available yet
    }
  }, [loadSimState]);

  // Required resources based on incident type
  const getRequiredResources = useCallback((incidentType: string, severity: string): string[] => {
    const resources: string[] = ['AMBULANCE', 'HOSPITAL'];
    if (incidentType === 'ROAD_ACCIDENT' || incidentType === 'STRUCTURAL_COLLAPSE') {
      resources.push('POLICE');
    }
    if (incidentType === 'FIRE_EXPLOSION' || incidentType === 'HAZMAT_SPILL') {
      resources.push('FIRE_STATION');
      resources.push('POLICE');
    }
    if (severity === 'CRITICAL' || severity === 'HIGH') {
      resources.push('BLOOD_BANK');
    }
    if (incidentType === 'ROAD_ACCIDENT') {
      resources.push('FIRE_STATION');
    }
    return [...new Set(resources)];
  }, []);

  // Resource cards from recommendations (display data)
  const [resourceCards, setResourceCards] = useState<ScoredResource[]>([]);

  // Overall response stats from sim state
  const responseStats = (() => {
    if (!simState) return { total: 0, active: 0, completed: 0, pending: 0 };
    const entries = Object.entries(simState.responseState);
    return {
      total: entries.length,
      active: entries.filter(([, s]) => isActiveStatus(s.currentStatus)).length,
      completed: entries.filter(([, s]) => isCompleteStatus(s.currentStatus)).length,
      pending: entries.filter(([, s]) => s.currentStatus === 'PENDING' || s.currentStatus === 'AVAILABLE').length,
    };
  })();

  // ── Load DB resources on mount ────────────────────────────────────────
  useEffect(() => {
    listResources()
      .then((data) => setDbResources(data.resources))
      .catch(() => {});
  }, []);

  // ── Restore previous submission from sessionStorage ──────────────────
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const raw = sessionStorage.getItem(RESULT_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { result: SubmissionResult; resourceCards: ScoredResource[]; recommendationSummary: string | null; routeInfo: { distance: string; duration: string; isReal: boolean } | null; locationSource: 'GPS' | 'manual' | 'demo' };
        setResult(saved.result);
        setResourceCards(saved.resourceCards);
        setRecommendationSummary(saved.recommendationSummary);
        setRouteInfo(saved.routeInfo);
        setLocationSource(saved.locationSource);
        setSubmitted(true);
      }
    } catch {
      sessionStorage.removeItem(RESULT_STORAGE_KEY);
    }
  }, []);

  const updateField = useCallback(<K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const toggleIndicator = useCallback((key: 'hasFire' | 'hasHazmat' | 'hasTrauma' | 'hasRoadBlockage') => {
    setForm((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  // ── Location handlers ───────────────────────────────────────────────

  const handleLocationSelect = useCallback((lat: number, lng: number) => {
    setSelectedPosition([lat, lng]);
    setForm((prev) => ({
      ...prev,
      latitude: lat.toFixed(6),
      longitude: lng.toFixed(6),
    }));
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next.latitude;
      delete next.longitude;
      return next;
    });
  }, []);

  const handleUseMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoStatus('error');
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }
    setGeoStatus('loading');
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setGeoStatus('success');
        setLocationSource('GPS');
        setSelectedDemoLocation(null);
        setMapCenter([lat, lng]);
        handleLocationSelect(lat, lng);
      },
      (err) => {
        setGeoStatus('error');
        if (err.code === 1) {
          setGeoError('Location permission denied. Please allow location access in your browser settings, or select the location on the map.');
        } else if (err.code === 2) {
          setGeoError('Unable to determine your location. Please try again or select the location on the map.');
        } else {
          setGeoError('Location request timed out. Please try again or select the location on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }, [handleLocationSelect]);

  const handleSelectDemoLocation = useCallback((loc: DemoLocation) => {
    setSelectedDemoLocation(loc);
    setSelectedPosition([loc.latitude, loc.longitude]);
    setMapCenter([loc.latitude, loc.longitude]);
    setGeoStatus('success');
    setGeoError(null);
    setForm((prev) => ({
      ...prev,
      latitude: loc.latitude.toFixed(6),
      longitude: loc.longitude.toFixed(6),
      locationDescription: loc.description,
    }));
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next.latitude;
      delete next.longitude;
      delete next.locationDescription;
      return next;
    });
  }, []);

  // ── Validation ──────────────────────────────────────────────────────

  function validate(): boolean {
    const errors: Record<string, string> = {};

    if (!form.incidentType) {
      errors.incidentType = 'Please select an emergency type.';
    }

    const lat = parseFloat(form.latitude);
    if (form.latitude === '' || isNaN(lat) || lat < -90 || lat > 90) {
      errors.latitude = 'A valid location is required — use GPS, click the map, or select a demo location.';
    }

    const lng = parseFloat(form.longitude);
    if (form.longitude === '' || isNaN(lng) || lng < -180 || lng > 180) {
      errors.longitude = 'A valid location is required — use GPS, click the map, or select a demo location.';
    }

    if (!form.locationDescription.trim() || form.locationDescription.trim().length < 3) {
      errors.locationDescription = 'Landmark or location description is required (min 3 characters).';
    }

    if (!form.chiefComplaint.trim() || form.chiefComplaint.trim().length < 3) {
      errors.chiefComplaint = 'Chief complaint is required (min 3 characters).';
    }

    const casualties = parseInt(form.casualtyCount, 10);
    if (isNaN(casualties) || casualties < 0) {
      errors.casualtyCount = 'Casualty count must be 0 or more.';
    }

    const unconscious = parseInt(form.unconsciousCount, 10);
    if (isNaN(unconscious) || unconscious < 0) {
      errors.unconsciousCount = 'Unconscious count must be 0 or more.';
    }

    if (!isNaN(unconscious) && !isNaN(casualties) && unconscious > casualties) {
      errors.unconsciousCount = 'Unconscious count cannot exceed total casualties.';
    }

    if (form.notes.length > 2000) {
      errors.notes = 'Notes must be 2000 characters or fewer.';
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  }

  // ── Submit ──────────────────────────────────────────────────────────

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (!validate()) return;
    if (!form.incidentType) return;

    setIsSubmitting(true);
    try {
      const response: CreateIncidentResponse = await createIncident({
        incidentType: form.incidentType,
        latitude: parseFloat(form.latitude),
        longitude: parseFloat(form.longitude),
        locationSource: locationSource,
        locationDescription: form.locationDescription.trim(),
        chiefComplaint: form.chiefComplaint.trim(),
        casualtyCount: parseInt(form.casualtyCount, 10) || 0,
        unconsciousCount: parseInt(form.unconsciousCount, 10) || 0,
        hasFire: form.hasFire,
        hasHazmat: form.hasHazmat,
        hasTrauma: form.hasTrauma,
        hasRoadBlockage: form.hasRoadBlockage,
        notes: form.notes.trim() || undefined,
      });

      // Store full result from backend
      setResult({
        incidentId: response.incident.id,
        trackingNumber: response.incident.trackingNumber,
        incidentType: response.incident.incidentType,
        status: response.incident.status,
        severity: response.triage.severity,
        priority: response.triage.priority,
        triageScore: response.triage.triageScore,
        triageReasoning: response.triage.triageReasoning,
        recommendedResources: Array.isArray(response.triage.recommendedResources)
          ? response.triage.recommendedResources
          : JSON.parse(response.triage.recommendedResources || '[]'),
        latitude: response.incident.latitude,
        longitude: response.incident.longitude,
        locationDescription: response.incident.locationDescription,
        chiefComplaint: response.incident.chiefComplaint,
        casualtyCount: response.incident.casualtyCount,
        unconsciousCount: response.incident.unconsciousCount,
        reportedTimestamp: response.incident.reportedTimestamp,
        assignedResource: response.incident.assignedResource ?? null,
        assignedHospital: response.incident.assignedHospital ?? null,
      });

      // Compute resource recommendations — merge DB resources with demo
      const lat = parseFloat(form.latitude);
      const lng = parseFloat(form.longitude);
      const allGeoResources: GeoResource[] =
        dbResources.length > 0
          ? [
              ...DEMO_RESOURCES,
              ...dbResources.map((r) => ({
                id: r.id,
                name: r.name,
                type: r.type as GeoResource['type'],
                latitude: r.latitude,
                longitude: r.longitude,
                address: r.address || '',
                area: r.address || '',
                status: (['AVAILABLE', 'BUSY', 'MAINTENANCE', 'OFFLINE'].includes(r.status)
                  ? r.status
                  : 'AVAILABLE') as GeoResource['status'],
                capabilities: r.capabilities ? JSON.parse(r.capabilities) : undefined,
              })),
            ]
          : DEMO_RESOURCES;
      const { recommended, summary } = getRecommendations(
        form.incidentType,
        response.triage.severity,
        lat,
        lng,
        allGeoResources,
      );
      setRecommendationSummary(summary);

      // Fetch real route to top recommended resource
      if (recommended.length > 0) {
        const top = recommended[0];
        getRoute({ lat, lng }, { lat: top.latitude, lng: top.longitude })
          .then((route) => {
            setRouteInfo({
              distance: route.distanceFormatted,
              duration: route.durationFormatted,
              isReal: route.isRealRoute,
            });
          })
          .catch(() => {});
      }

      // Store resource cards for display
      setResourceCards(recommended);

      // Initialize response simulation on backend
      const requiredResources = getRequiredResources(form.incidentType, response.triage.severity);
      handleInitializeSim(response.incident.id, requiredResources);

      setSubmitted(true);

      // Persist result so refreshing the page does not lose the incident context
      sessionStorage.setItem(
        RESULT_STORAGE_KEY,
        JSON.stringify({
          result: {
            incidentId: response.incident.id,
            trackingNumber: response.incident.trackingNumber,
            incidentType: response.incident.incidentType,
            status: response.incident.status,
            severity: response.triage.severity,
            priority: response.triage.priority,
            triageScore: response.triage.triageScore,
            triageReasoning: response.triage.triageReasoning,
            recommendedResources: Array.isArray(response.triage.recommendedResources)
              ? response.triage.recommendedResources
              : JSON.parse(response.triage.recommendedResources || '[]'),
            latitude: response.incident.latitude,
            longitude: response.incident.longitude,
            locationDescription: response.incident.locationDescription,
            chiefComplaint: response.incident.chiefComplaint,
            casualtyCount: response.incident.casualtyCount,
            unconsciousCount: response.incident.unconsciousCount,
            reportedTimestamp: response.incident.reportedTimestamp,
            assignedResource: response.incident.assignedResource ?? null,
            assignedHospital: response.incident.assignedHospital ?? null,
          },
          resourceCards: recommended,
          recommendationSummary: summary,
          routeInfo: null, // will be filled asynchronously
          locationSource,
        }),
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleNewReport() {
    sessionStorage.removeItem(RESULT_STORAGE_KEY);
    setForm(INITIAL_FORM);
    setResult(null);
    setSubmitted(false);
    setSubmitError(null);
    setValidationErrors({});
    setRecommendationSummary(null);
    setRouteInfo(null);
    setSelectedPosition(null);
    setSelectedDemoLocation(null);
    setGeoStatus('idle');
    setGeoError(null);
    setSimState(null);
    setSimTimeline([]);
    setResponseError(null);
    setResourceCards([]);
    setAdvancing(null);
  }



  // ── Helpers ─────────────────────────────────────────────────────────

  const getIncidentTypeLabel = (type: string) => {
    const found = INCIDENT_TYPES.find((t) => t.value === type);
    return found ? found.label : type.replace(/_/g, ' ');
  };

  const getIncidentTypeIcon = (type: string) => {
    const found = INCIDENT_TYPES.find((t) => t.value === type);
    return found ? found.icon : Siren;
  };

  const parseRecommendedResources = (raw: string[]): string[] => raw;

  // ── Render: Success State ───────────────────────────────────────────

  if (submitted && result) {
    const sevStyle = SEVERITY_STYLES[result.severity] || SEVERITY_STYLES.LOW;
    const statStyle = STATUS_STYLES[result.status] || STATUS_STYLES.REPORTED;
    const TypeIcon = getIncidentTypeIcon(result.incidentType);
    const parsedResources = parseRecommendedResources(result.recommendedResources);

    return (
      <AppShell activeRoute="/report-emergency">
        <div className={styles.mainContent}>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            {/* ── Success Header ─────────────────────────────────── */}
            <div className={styles.successHeader}>
              <div className={styles.successIconWrap}>
                <CheckCircle2 size={36} />
              </div>
              <div>
                <h2 className={styles.successTitle}>Emergency Reported Successfully</h2>
                <p className={styles.successSubtitle}>
                  Your incident has been received, triaged, and logged. Audit trail and notifications have been triggered automatically.
                </p>
              </div>
            </div>

            {/* ── Primary Identity Cards ─────────────────────────── */}
            <div className={styles.identityRow}>
              <div className={styles.identityCard}>
                <span className={styles.identityLabel}>Incident ID</span>
                <span className={styles.identityValueMono}>{result.incidentId.slice(0, 8)}…</span>
              </div>
              <div className={styles.identityCard}>
                <span className={styles.identityLabel}>Tracking Number</span>
                <span className={styles.identityValueMono}>{result.trackingNumber}</span>
              </div>
              <div className={styles.identityCard}>
                <span className={styles.identityLabel}>Status</span>
                <span
                  className={styles.pillBadge}
                  style={{ color: statStyle.color, background: statStyle.bg, border: `1px solid ${statStyle.border}` }}
                >
                  {result.status}
                </span>
              </div>
            </div>

            {/* ── Incident Summary Grid ──────────────────────────── */}
            <div className={styles.resultSection}>
              <div className={styles.resultSectionTitle}>
                <Info size={15} /> Incident Summary
              </div>
              <div className={styles.summaryGrid}>
                <div className={styles.summaryItem}>
                  <div className={styles.summaryIcon}><TypeIcon size={18} /></div>
                  <div>
                    <div className={styles.summaryLabel}>Emergency Type</div>
                    <div className={styles.summaryValue}>{getIncidentTypeLabel(result.incidentType)}</div>
                  </div>
                </div>
                <div className={styles.summaryItem}>
                  <div className={styles.summaryIcon}><Zap size={18} style={{ color: sevStyle.color }} /></div>
                  <div>
                    <div className={styles.summaryLabel}>Severity</div>
                    <div className={styles.summaryValue} style={{ color: sevStyle.color }}>{result.severity}</div>
                  </div>
                </div>
                <div className={styles.summaryItem}>
                  <div className={styles.summaryIcon}><AlertTriangle size={18} style={{ color: '#a78bfa' }} /></div>
                  <div>
                    <div className={styles.summaryLabel}>Priority</div>
                    <div className={styles.summaryValue}>{result.priority}</div>
                  </div>
                </div>
                <div className={styles.summaryItem}>
                  <div className={styles.summaryIcon}><Brain size={18} style={{ color: '#60a5fa' }} /></div>
                  <div>
                    <div className={styles.summaryLabel}>Triage Score</div>
                    <div className={styles.summaryValue}>{result.triageScore}/100</div>
                  </div>
                </div>
                <div className={styles.summaryItem}>
                  <div className={styles.summaryIcon}><User size={18} /></div>
                  <div>
                    <div className={styles.summaryLabel}>Casualties</div>
                    <div className={styles.summaryValue}>
                      {result.casualtyCount} total
                      {result.unconsciousCount > 0 && `, ${result.unconsciousCount} unconscious`}
                    </div>
                  </div>
                </div>
                <div className={styles.summaryItem}>
                  <div className={styles.summaryIcon}><Clock size={18} /></div>
                  <div>
                    <div className={styles.summaryLabel}>Reported</div>
                    <div className={styles.summaryValue}>
                      {new Date(result.reportedTimestamp).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Chief Complaint ────────────────────────────────── */}
            <div className={styles.resultSection}>
              <div className={styles.resultSectionTitle}>
                <Stethoscope size={15} /> Chief Complaint
              </div>
              <p className={styles.complaintText}>{result.chiefComplaint}</p>
            </div>

            {/* ── Location ───────────────────────────────────────── */}
            <div className={styles.resultSection}>
              <div className={styles.resultSectionTitle}>
                <MapPin size={15} /> Emergency Location
              </div>
              <div className={styles.locationDetail}>
                <div className={styles.locationCoords}>
                  <span>Lat: {result.latitude.toFixed(6)}</span>
                  <span>Lng: {result.longitude.toFixed(6)}</span>
                </div>
                <p className={styles.locationDescription}>{result.locationDescription}</p>
                {selectedPosition && (
                  <span
                    className={styles.pillBadge}
                    style={{
                      background: locationSource === 'GPS' ? 'rgba(34,197,94,0.12)' : locationSource === 'manual' ? 'rgba(59,130,246,0.12)' : 'rgba(245,158,11,0.12)',
                      color: locationSource === 'GPS' ? '#4ade80' : locationSource === 'manual' ? '#93c5fd' : '#fbbf24',
                      border: `1px solid ${locationSource === 'GPS' ? 'rgba(34,197,94,0.25)' : locationSource === 'manual' ? 'rgba(59,130,246,0.25)' : 'rgba(245,158,11,0.25)'}`,
                    }}
                  >
                    {locationSource === 'GPS' ? '📍 GPS Detected' : locationSource === 'manual' ? '🗺️ Manually Selected' : `📋 ${selectedDemoLocation?.name || 'Demo Location'}`}
                  </span>
                )}
              </div>
            </div>

            {/* ── Triage Reasoning ───────────────────────────────── */}
            <div className={styles.resultSection}>
              <div className={styles.resultSectionTitle}>
                <Brain size={15} /> Triage Reasoning
              </div>
              <p className={styles.triageReasoning}>{result.triageReasoning}</p>
              {parsedResources.length > 0 && (
                <div className={styles.resourceTagRow}>
                  <span className={styles.resourceTagLabel}>Recommended resources:</span>
                  {parsedResources.map((r) => (
                    <span key={r} className={styles.resourceTag}>{r.replace(/_/g, ' ')}</span>
                  ))}
                </div>
              )}
            </div>

            {/* ── Assigned Resource / Dispatch Status ────────────── */}
            {result.assignedResource && (
              <div className={styles.resultSection}>
                <div className={styles.resultSectionTitle}>
                  <Truck size={15} /> Assigned Resource
                </div>
                <div className={styles.assignedResource}>
                  <div className={styles.assignedName}>{result.assignedResource.name}</div>
                  <div className={styles.assignedMeta}>
                    <span>Type: {result.assignedResource.type.replace(/_/g, ' ')}</span>
                    <span>Status: {result.assignedResource.status}</span>
                  </div>
                </div>
              </div>
            )}

            {/* ── Resource Response & Dispatch ──────────────────── */}
            {resourceCards.length > 0 && (
              <>
                {/* Simulation Badge */}
                <div className={styles.simBadge}>
                  <CircleDot size={13} />
                  <span>Simulation Mode — This is a controlled demo dispatch, not a real emergency response.</span>
                </div>

                {/* Response Status Summary */}
                <div className={styles.resultSection}>
                  <div className={styles.resultSectionTitle}>
                    <Truck size={15} /> Response Status
                  </div>
                  {recommendationSummary && (
                    <p className={styles.recSummary}>{recommendationSummary}</p>
                  )}
                  {routeInfo && (
                    <div className={styles.routeInfo}>
                      <Navigation size={14} />
                      <span>
                        Route to nearest: {routeInfo.distance} — {routeInfo.duration}
                        {routeInfo.isReal ? ' (OSRM road route)' : ' (straight-line estimate)'}
                      </span>
                    </div>
                  )}

                  {/* Status Summary Strip */}
                  <div className={styles.responseStatsStrip}>
                    <span className={styles.responseStatItem}>
                      <span className={styles.responseStatDot} style={{ background: '#94a3b8' }} />
                      {responseStats.pending} Pending
                    </span>
                    <span className={styles.responseStatItem}>
                      <span className={styles.responseStatDot} style={{ background: '#3b82f6' }} />
                      {responseStats.active} Active
                    </span>
                    <span className={styles.responseStatItem}>
                      <span className={styles.responseStatDot} style={{ background: '#22c55e' }} />
                      {responseStats.completed} Completed
                    </span>
                  </div>

                  {/* Overall Incident Status */}
                  {simState && (
                    <div className={styles.roleDetailRow}>
                      <Zap size={13} /> Overall Incident Status: <strong>{simState.incidentStatus.replace(/_/g, ' ')}</strong>
                    </div>
                  )}

                  {/* Dispatch All Button (dispatcher only) */}
                  {responseStats.pending > 0 && isDispatcher && (
                    <button
                      className={styles.dispatchAllBtn}
                      onClick={handleDispatchAll}
                      disabled={advancing === 'ALL'}
                    >
                      {advancing === 'ALL' ? (
                        <><span className={styles.miniSpinner} /> Dispatching All Resources…</>
                      ) : (
                        <><Siren size={14} /> Dispatch All Required Resources</>
                      )}
                    </button>
                  )}
                  {responseStats.pending > 0 && !isDispatcher && (
                    <div className={styles.roleDetailRow}>
                      <CircleDot size={13} /> Awaiting dispatcher to dispatch required resources
                    </div>
                  )}

                  {/* Resource Response Cards — Manual Step Controls */}
                  <div className={styles.recList}>
                    {resourceCards.map((rec) => {
                      const simResource = simState?.responseState[rec.type];
                      const currentStatus = simResource?.currentStatus || 'PENDING';
                      const meta = STATUS_META[currentStatus] || STATUS_META['PENDING'];
                      const typeIcon = RESOURCE_TYPE_ICONS[rec.type] || '📡';
                      const isComplete = simResource?.isComplete || false;
                      const progressPct = simResource ? getWorkflowProgress(simResource.stepIndex, simResource.totalSteps) : 0;
                      const isAdvancingThis = advancing === rec.type;
                      const nextLabel = simResource?.nextActionLabel || '';
                      const canAdvance = nextLabel && !isComplete && !isAdvancingThis;

                      return (
                        <div key={rec.id} className={`${styles.recItem} ${styles.recItemRole} ${isComplete ? styles.recItemTerminal : ''} ${rec.type === 'BLOOD_BANK' ? styles.recItemBloodBank : ''} ${rec.type === 'HOSPITAL' ? styles.recItemHospital : ''}`}>
                          {/* Card Header */}
                          <div className={styles.recItemHeader}>
                            <span className={styles.recItemType}>
                              <span className={styles.recItemTypeIcon}>{typeIcon}</span>
                              {RESOURCE_TYPE_LABELS[rec.type] || rec.type.replace(/_/g, ' ')}
                            </span>
                            <span className={styles.recDistance}>{formatDistance(rec.distance)}</span>
                          </div>
                          <div className={styles.recItemName}>{rec.name}</div>
                          <div className={styles.recItemArea}>{rec.area}</div>

                          {/* Status Badge */}
                          <div className={styles.responseStatusRow}>
                            <span
                              className={`${styles.responseStatusBadge} ${meta.pulse ? styles.responseStatusPulse : ''}`}
                              style={{ color: meta.color, background: meta.bgColor, borderColor: meta.borderColor }}
                            >
                              {meta.icon} {meta.label}
                            </span>
                          </div>

                          {/* Workflow Progress Bar */}
                          {simResource && simResource.totalSteps > 0 && (
                            <div className={styles.workflowProgress}>
                              <div className={styles.workflowProgressBar}>
                                <div className={styles.workflowProgressFill} style={{ width: `${progressPct}%` }} />
                              </div>
                              <span className={styles.workflowProgressLabel}>{simResource.stepIndex}/{simResource.totalSteps - 1} steps</span>
                            </div>
                          )}

                          {/* Blood Bank Specific Info */}
                          {rec.type === 'BLOOD_BANK' && (currentStatus === 'BLOOD_RESERVED' || currentStatus === 'READY_FOR_DELIVERY' || currentStatus === 'AVAILABILITY_CHECKED') && (
                            <div className={styles.bloodBankInfo}>
                              <span className={styles.bloodGroupBadge}>Blood Type: {getRandomBloodGroup()}</span>
                              <span className={styles.bloodUnitsBadge}>{getRandomUnits()} units available</span>
                            </div>
                          )}

                          {/* ETA for active vehicle resources */}
                          {isActiveStatus(currentStatus) && ['AMBULANCE', 'POLICE', 'FIRE_STATION'].includes(rec.type) && (
                            <div className={styles.roleDetailRow}>
                              <Clock size={13} /> ETA: {rec.distance < 1 ? `${Math.round(rec.distance * 1000)}m` : `${Math.round(rec.distance * 3)} min`}
                            </div>
                          )}

                          {/* Action Button — Manual Step Control (dispatcher only) */}
                          <div className={styles.responseActions}>
                            {canAdvance && isDispatcher && (
                              <button
                                className={styles.dispatchBtn}
                                onClick={() => handleAdvanceResource(rec.type)}
                                disabled={isAdvancingThis}
                              >
                                {isAdvancingThis ? (
                                  <><span className={styles.miniSpinner} /> Processing…</>
                                ) : (
                                  <>{typeIcon} {nextLabel}</>
                                )}
                              </button>
                            )}
                            {isComplete && (
                              <div className={styles.completeBadge}>
                                ✅ {simResource?.currentStepLabel || 'Completed'}
                              </div>
                            )}
                            {canAdvance && !isDispatcher && (
                              <div className={styles.awaitingDispatch}>
                                ⏳ Awaiting dispatcher action
                              </div>
                            )}
                          </div>

                          {/* Reason */}
                          <div className={styles.recItemReason}>{rec.reason}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* ── Response Timeline ──────────────────────────────── */}
                {simTimeline.length > 0 && (
                  <div className={styles.resultSection}>
                    <div className={styles.resultSectionTitle}>
                      <Clock size={15} /> Response Timeline
                    </div>
                    <div className={styles.timeline}>
                      {[...simTimeline].reverse().map((event, i) => {
                        const evMeta = STATUS_META[event.toStatus] || STATUS_META['PENDING'];
                        return (
                          <div key={event.id} className={styles.timelineItem}>
                            <div className={styles.timelineDot} style={{ background: evMeta.color }} />
                            {i < simTimeline.length - 1 && <div className={styles.timelineLine} />}
                            <div className={styles.timelineContent}>
                              <span className={styles.timelineTime}>
                                {new Date(event.timestamp).toLocaleTimeString('en-US', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })}
                              </span>
                              <span className={styles.timelineIcon}>{RESOURCE_TYPE_ICONS[event.resourceType] || '📡'}</span>
                              <span className={styles.timelineLabel} style={{ color: evMeta.color }}>
                                {event.description || event.action}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Response Error */}
                {responseError && (
                  <div className={styles.errorBanner}>
                    <AlertTriangle size={16} /> {responseError}
                  </div>
                )}
              </>
            )}

            {/* ── Actions ────────────────────────────────────────── */}
            <div className={styles.successActions}>
              <a href="/" className={styles.returnButton}>
                <LayoutGrid size={16} /> Back to Home
              </a>
              <button onClick={handleNewReport} className={styles.newReportButton}>
                <FileText size={16} /> Report Another Emergency
              </button>
            </div>
          </motion.div>
        </div>
      </AppShell>
    );
  }

  // ── Render: Form State ──────────────────────────────────────────────

  return (
    <AppShell activeRoute="/report-emergency">
      <div className={styles.mainContent}>
        <header className={styles.pageHeader}>
          <div>
            <p className={styles.eyebrow}>Emergency Operations</p>
            <h1 className={styles.pageTitle}>
              <Siren size={28} /> Report Emergency
            </h1>
            <p className={styles.pageSubtitle}>
              Submit a new emergency incident. All fields with * are required. Reports are automatically triaged upon submission.
            </p>
          </div>
          <div className={styles.headerBadge}>
            <span className={styles.pulse} />
            Live Reporting
          </div>
        </header>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className={styles.formContainer}
        >
          <form onSubmit={handleSubmit} className={styles.formGrid} noValidate>
            {/* ── Error Banner ──────────────────────────────────────── */}
            <AnimatePresence>
              {submitError && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className={styles.errorBanner}
                >
                  <AlertTriangle size={16} />
                  {submitError}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Emergency Type ────────────────────────────────────── */}
            <div className={styles.sectionGroup}>
              <div className={styles.sectionLabel}>
                <AlertTriangle size={14} /> Emergency Type *
              </div>
              <div className={styles.typeGrid}>
                {INCIDENT_TYPES.map(({ value, label, icon: Icon, description }) => (
                  <button
                    key={value}
                    type="button"
                    className={`${styles.typeCard} ${form.incidentType === value ? styles.selected : ''}`}
                    onClick={() => updateField('incidentType', value)}
                  >
                    <div className={styles.typeCardIcon}>
                      <Icon size={22} />
                    </div>
                    <span className={styles.typeCardLabel}>{label}</span>
                    <span className={styles.typeCardDesc}>{description}</span>
                  </button>
                ))}
              </div>
              {validationErrors.incidentType && (
                <div className={styles.errorInline}>{validationErrors.incidentType}</div>
              )}
            </div>

            {/* ── Location ──────────────────────────────────────────── */}
            <div className={styles.sectionGroup}>
              <div className={styles.sectionLabel}>
                <MapPin size={14} /> Location Details *
              </div>
              <p className={styles.sectionHint}>Where is the emergency happening? Use GPS, click the map, or pick a known location.</p>

              {/* Demo Locations Quick Select */}
              <div className={styles.demoLocationsSection}>
                <span className={styles.demoTag}>QUICK LOCATIONS</span>
                <div className={styles.demoLocationsGrid}>
                  {DEMO_LOCATIONS.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      className={`${styles.demoLocationBtn} ${selectedDemoLocation?.id === loc.id ? styles.demoLocationActive : ''}`}
                      onClick={() => handleSelectDemoLocation(loc)}
                      disabled={isSubmitting}
                    >
                      <MapPin size={13} />
                      <span>{loc.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Use My Current Location button */}
              <div className={styles.locationActions}>
                <button
                  type="button"
                  className={styles.locationBtn}
                  onClick={handleUseMyLocation}
                  disabled={geoStatus === 'loading' || isSubmitting}
                >
                  {geoStatus === 'loading' ? (
                    <><span className={styles.miniSpinner} /> Detecting your location…</>
                  ) : (
                    <><Crosshair size={16} /> Use My Current Location</>
                  )}
                </button>
                <span className={styles.orDivider}>or</span>
                <span className={styles.orHint}>Select the exact emergency location on the map below</span>
              </div>

              {/* Geolocation feedback */}
              {geoStatus === 'success' && (
                <div className={styles.geoSuccess}>
                  <CheckCircle2 size={14} /> Location confirmed
                </div>
              )}
              {geoStatus === 'error' && geoError && (
                <div className={styles.geoError}>
                  <AlertTriangle size={14} /> {geoError}
                </div>
              )}

              {/* Interactive Map */}
              <div className={styles.mapContainer}>
                <MapContainer
                  center={mapCenter}
                  zoom={selectedPosition ? 14 : 12}
                  className={styles.map}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapClickHandler onLocationSelect={handleLocationSelect} />
                  <CenterUpdater center={mapCenter} />
                  {selectedPosition && (
                    <Marker position={selectedPosition} icon={emergencyIcon} />
                  )}
                </MapContainer>
                {!selectedPosition && (
                  <div className={styles.mapOverlay}>
                    <MapPin size={24} />
                    <span>Click anywhere on the map to set the emergency location</span>
                  </div>
                )}
              </div>

              {/* Location Confirmation Card */}
              {selectedPosition ? (
                <div className={styles.locationConfirm}>
                  <div className={styles.confirmHeader}>
                    <CheckCircle2 size={16} />
                    <span>Emergency location confirmed</span>
                  </div>
                  <div className={styles.confirmCoords}>
                    <div className={styles.coordItem}>
                      <span className={styles.coordLabel}>Latitude</span>
                      <span className={styles.coordValue}>{selectedPosition[0].toFixed(6)}</span>
                    </div>
                    <div className={styles.coordDivider} />
                    <div className={styles.coordItem}>
                      <span className={styles.coordLabel}>Longitude</span>
                      <span className={styles.coordValue}>{selectedPosition[1].toFixed(6)}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className={styles.locationEmpty}>
                  <MapPin size={16} />
                  <span>No location selected — click the map or use your current location</span>
                </div>
              )}

              {validationErrors.latitude && (
                <div className={styles.errorInline}>{validationErrors.latitude}</div>
              )}

              {/* Landmark field */}
              <div className={styles.field}>
                <label htmlFor="locationDescription">Landmark / Additional Directions *</label>
                <input
                  id="locationDescription"
                  type="text"
                  placeholder="e.g. Near JSS Hospital main gate, opposite the bus stop, west side…"
                  value={form.locationDescription}
                  onChange={(e) => updateField('locationDescription', e.target.value)}
                  disabled={isSubmitting}
                />
                <span className={styles.fieldHint}>Help responders identify the exact access point.</span>
                {validationErrors.locationDescription && (
                  <div className={styles.errorInline}>{validationErrors.locationDescription}</div>
                )}
              </div>
            </div>

            {/* ── Incident Details ──────────────────────────────────── */}
            <div className={styles.sectionGroup}>
              <div className={styles.sectionLabel}>
                <Stethoscope size={14} /> Incident Details
              </div>
              <div className={styles.field}>
                <label htmlFor="chiefComplaint">Chief Complaint *</label>
                <textarea
                  id="chiefComplaint"
                  placeholder="Describe the primary issue — what is happening right now? What symptoms or conditions are visible?"
                  value={form.chiefComplaint}
                  onChange={(e) => updateField('chiefComplaint', e.target.value)}
                  disabled={isSubmitting}
                />
                {validationErrors.chiefComplaint && (
                  <div className={styles.errorInline}>{validationErrors.chiefComplaint}</div>
                )}
              </div>
              <div className={`${styles.fieldRow} ${styles.twoCol}`}>
                <div className={styles.field}>
                  <label htmlFor="casualtyCount">Casualty Count</label>
                  <input
                    id="casualtyCount"
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.casualtyCount}
                    onChange={(e) => updateField('casualtyCount', e.target.value)}
                    disabled={isSubmitting}
                  />
                  {validationErrors.casualtyCount && (
                    <div className={styles.errorInline}>{validationErrors.casualtyCount}</div>
                  )}
                </div>
                <div className={styles.field}>
                  <label htmlFor="unconsciousCount">Unconscious Count</label>
                  <input
                    id="unconsciousCount"
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.unconsciousCount}
                    onChange={(e) => updateField('unconsciousCount', e.target.value)}
                    disabled={isSubmitting}
                  />
                  {validationErrors.unconsciousCount && (
                    <div className={styles.errorInline}>{validationErrors.unconsciousCount}</div>
                  )}
                </div>
              </div>
            </div>

            {/* ── Indicators ────────────────────────────────────────── */}
            <div className={styles.sectionGroup}>
              <div className={styles.sectionLabel}>
                <AlertTriangle size={14} /> Situation Indicators
              </div>
              <div className={styles.checkboxGrid}>
                {INDICATORS.map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    className={`${styles.checkboxItem} ${form[key] ? styles.checked : ''}`}
                    onClick={() => toggleIndicator(key)}
                  >
                    <div className={styles.checkboxBox}>
                      {form[key] && <CheckCircle2 size={12} color="white" />}
                    </div>
                    <Icon size={16} color={form[key] ? '#60a5fa' : '#94a3b8'} />
                    <span className={styles.checkboxLabel}>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* ── Notes ─────────────────────────────────────────────── */}
            <div className={styles.sectionGroup}>
              <div className={styles.sectionLabel}>
                <FileText size={14} /> Additional Notes
              </div>
              <div className={styles.field}>
                <textarea
                  id="notes"
                  placeholder="Any extra context — number of vehicles, visible injuries, weather conditions, access challenges…"
                  value={form.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  disabled={isSubmitting}
                  style={{ minHeight: '100px' }}
                />
                <div style={{ textAlign: 'right', fontSize: '0.8rem', color: '#64748b' }}>
                  {form.notes.length}/2000
                </div>
                {validationErrors.notes && (
                  <div className={styles.errorInline}>{validationErrors.notes}</div>
                )}
              </div>
            </div>

            {/* ── Submit ────────────────────────────────────────────── */}
            <div className={styles.submitArea}>
              <span className={styles.submitInfo}>
                <Zap size={14} /> All reports are triaged automatically upon submission.
              </span>
              <button
                type="submit"
                className={styles.submitButton}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <span className={styles.spinner} /> Submitting Emergency Report…
                  </>
                ) : (
                  <>
                    <Siren size={18} /> Submit Emergency Report
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AppShell>
  );
}
