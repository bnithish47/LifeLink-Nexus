import { useState, useMemo, useCallback, useEffect } from 'react';
import { getRoute, type RouteResult } from '../../shared/routingService';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Truck,
  Hospital,
  Shield,
  Flame,
  Droplets,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Zap,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  listResources,
  dispatchResource,
  advanceResourceLifecycle,
  getAssignedResourcesWithLifecycle,
  type Resource,
  type DispatchPayload,
  type AssignedResourceWithLifecycle,
} from '../../api/resourceApi';
import { listHospitals, type Hospital as HospitalRecord } from '../../api/hospitalApi';
import { haversineDistance, formatDistance } from '../../shared/geoUtils';
import type { Incident } from '../../api/incidentApi';
import styles from './DispatchPanel.module.css';

// ── Resource Type Config ────────────────────────────────────────────────

const RESOURCE_ICONS: Record<string, typeof Truck> = {
  HOSPITAL: Hospital,
  AMBULANCE: Truck,
  POLICE: Shield,
  FIRE_STATION: Flame,
  BLOOD_BANK: Droplets,
};

const RESOURCE_COLORS: Record<string, string> = {
  HOSPITAL: '#3b82f6',
  AMBULANCE: '#ef4444',
  POLICE: '#f59e0b',
  FIRE_STATION: '#f97316',
  BLOOD_BANK: '#a855f7',
};

const STATUS_COLORS: Record<string, string> = {
  AVAILABLE: '#22c55e',
  BUSY: '#f59e0b',
  ON_SCENE: '#8b5cf6',
  MAINTENANCE: '#64748b',
  OFFLINE: '#ef4444',
  DISPATCHED: '#3b82f6',
  STANDBY: '#06b6d4',
};

// ── Component ──────────────────────────────────────────────────────────

interface DispatchPanelProps {
  incident: Incident;
  onClose: () => void;
  onDispatchComplete?: () => void;
}

export function DispatchPanel({ incident, onClose, onDispatchComplete }: DispatchPanelProps) {
  const [resources, setResources] = useState<Resource[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedResource, setSelectedResource] = useState<Resource | null>(null);
  const [selectedHospital, setSelectedHospital] = useState<HospitalRecord | null>(null);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<'success' | 'error' | null>(null);
  const [hasNewDispatch, setHasNewDispatch] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [expandedResource, setExpandedResource] = useState<string | null>(null);
  const [topRoutes, setTopRoutes] = useState<RouteResult[]>([]);
  const [dispatchedAssignments, setDispatchedAssignments] = useState<AssignedResourceWithLifecycle[]>([]);
  const [advancingId, setAdvancingId] = useState<string | null>(null);

  // ── Load existing dispatched resources on mount ─────────────────────

  useEffect(() => {
    let cancelled = false;
    getAssignedResourcesWithLifecycle(incident.id)
      .then((result) => {
        if (!cancelled) {
          const active = result.assignments.filter(a => a.status === 'ACTIVE');
          const completed = result.assignments.filter(a => a.status === 'COMPLETED');
          if (active.length > 0 || completed.length > 0) {
            setDispatchedAssignments(result.assignments);
            // Don't set dispatchResult — this is existing data, not a new dispatch
          }
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [incident.id]);

  // ── Fetch and rank resources ────────────────────────────────────────

  const loadResources = useCallback(async () => {
    setIsLoading(true);
    try {
      const dbResources = await listResources({ status: 'AVAILABLE' });

      // Use only real DB resources for dispatch — demo resources are display-only
      // and cannot be dispatched since their IDs don't exist in the database.
      // Get IDs of resources already assigned to this incident to exclude them
      const assignedResourceIds = new Set(dispatchedAssignments.map(a => a.resourceId));

      const sorted: Resource[] = dbResources.resources
        .filter(r => !assignedResourceIds.has(r.id)) // Exclude already-assigned resources
        .map((r) => ({
          ...r,
          distance: haversineDistance(
            incident.latitude, incident.longitude,
            r.latitude, r.longitude
          ),
        } as Resource & { distance: number }))
        .sort((a, b) => (a as Resource & { distance: number }).distance - (b as Resource & { distance: number }).distance);

      setResources(sorted);
    } catch (err) {
      // If the API call fails (e.g. not authenticated), show error state
      console.warn('Failed to load resources from database:', err);
      setResources([]);
    } finally {
      setIsLoading(false);
    }
  }, [incident.latitude, incident.longitude, dispatchedAssignments]);

  // Load on mount
  useEffect(() => {
    loadResources();
  }, [loadResources]);

  // ── Ranked resources by incident relevance ───────────────────────────

  const rankedResources = useMemo(() => {
    const typeRelevance: Record<string, Record<string, number>> = {
      ROAD_ACCIDENT: { AMBULANCE: 10, HOSPITAL: 8, POLICE: 6, FIRE_STATION: 3, BLOOD_BANK: 2 },
      FIRE_EXPLOSION: { FIRE_STATION: 10, AMBULANCE: 7, HOSPITAL: 7, POLICE: 4, BLOOD_BANK: 3 },
      MEDICAL_EMERGENCY: { AMBULANCE: 10, HOSPITAL: 9, BLOOD_BANK: 6, FIRE_STATION: 2, POLICE: 1 },
      HAZMAT_SPILL: { FIRE_STATION: 10, AMBULANCE: 7, HOSPITAL: 6, POLICE: 5, BLOOD_BANK: 1 },
      STRUCTURAL_COLLAPSE: { FIRE_STATION: 10, AMBULANCE: 9, HOSPITAL: 8, POLICE: 4, BLOOD_BANK: 3 },
    };

    const relevance = typeRelevance[incident.incidentType] ?? {};

    return resources.map((r) => {
      // Use pre-computed distance if available (from loadResources), otherwise compute
      const dist = (r as Resource & { distance?: number }).distance ?? haversineDistance(
        incident.latitude, incident.longitude,
        r.latitude, r.longitude
      );
      const typeWeight = relevance[r.type] ?? 0;
      const isAvailable = r.status === 'AVAILABLE';
      const score = typeWeight * (isAvailable ? 100 : 50) - Math.round(dist * 10);

      return { ...r, distance: dist, score, typeWeight, isAvailable };
    }).sort((a, b) => b.score - a.score);
  }, [resources, incident]);

  // ── Top recommendations per category ─────────────────────────────────

  const topByCategory = useMemo(() => {
    const categories: Record<string, typeof rankedResources[0]> = {};
    for (const r of rankedResources) {
      if (r.typeWeight > 0 && (!categories[r.type] || r.score > categories[r.type].score)) {
        categories[r.type] = r;
      }
    }
    return Object.values(categories).sort((a, b) => b.score - a.score);
  }, [rankedResources]);

  const routeByResourceId = useMemo(() => {
    const map = new Map<string, RouteResult>();
    const available = rankedResources.filter(r => r.status === 'AVAILABLE').slice(0, 4);
    available.forEach((r, i) => {
      if (topRoutes[i]) map.set(r.id, topRoutes[i]);
    });
    return map;
  }, [rankedResources, topRoutes]);

  // ── Fetch hospitals for ambulance dispatch ─────────────────────────

  useEffect(() => {
    let cancelled = false;
    listHospitals()
      .then((data) => { if (!cancelled) setHospitals(data.hospitals); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Hospitals ranked by distance to incident
  const rankedHospitals = useMemo(() => {
    return hospitals
      .map((h) => ({
        ...h,
        distance: haversineDistance(incident.latitude, incident.longitude, h.latitude, h.longitude),
      }))
      .sort((a, b) => a.distance - b.distance);
  }, [hospitals, incident.latitude, incident.longitude]);

  // ── Fetch real routes for top recommendations ──────────────────────

  useEffect(() => {
    if (rankedResources.length === 0) return;
    let cancelled = false;
    const top = rankedResources.filter(r => r.status === 'AVAILABLE').slice(0, 4);
    Promise.all(
      top.map((r) =>
        getRoute(
          { lat: incident.latitude, lng: incident.longitude },
          { lat: r.latitude, lng: r.longitude },
        )
      ),
    ).then((routes) => {
      if (!cancelled) setTopRoutes(routes);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [incident.latitude, incident.longitude, rankedResources]);

  // ── Dispatch handler ─────────────────────────────────────────────────

  const requiresHospital = selectedResource?.type === 'AMBULANCE';

  useEffect(() => {
    if (!selectedResource || selectedResource.type !== 'AMBULANCE') {
      setSelectedHospital(null);
    }
  }, [selectedResource]);

  const handleDispatch = async () => {
    if (!selectedResource) return;

    const hospitalId = selectedHospital?.id ?? selectedResource.hospitalId ?? undefined;
    if (requiresHospital && !hospitalId) {
      setDispatchResult('error');
      setErrorMessage('Please select a hospital before dispatching an ambulance.');
      return;
    }

    setIsDispatching(true);
    setDispatchResult(null);
    setErrorMessage('');

    try {
      const payload: DispatchPayload = {
        resourceId: selectedResource.id,
        incidentId: incident.id,
      };

      if (hospitalId) {
        payload.hospitalId = hospitalId;
      }

      await dispatchResource(payload);

      setDispatchResult('success');
      setHasNewDispatch(true);
      onDispatchComplete?.();
      // Fetch assigned resources with lifecycle state (all, not just active)
      try {
        const assigned = await getAssignedResourcesWithLifecycle(incident.id);
        setDispatchedAssignments(assigned.assignments);
      } catch {
        // Non-fatal
      }
    } catch (err) {
      setDispatchResult('error');
      setErrorMessage(err instanceof Error ? err.message : 'Dispatch failed');
    } finally {
      setIsDispatching(false);
    }
  };

  // ── Lifecycle advance handler ─────────────────────────────────────

  const handleAdvanceLifecycle = async (assignmentId: string) => {
    setAdvancingId(assignmentId);
    try {
      await advanceResourceLifecycle(assignmentId);
      // Refresh the dispatched assignments list (all, not just active)
      const assigned = await getAssignedResourcesWithLifecycle(incident.id);
      setDispatchedAssignments(assigned.assignments);
      onDispatchComplete?.(); // refresh parent data (incidents, timeline, etc.)
    } catch (err) {
      setDispatchResult('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to advance lifecycle');
      setTimeout(() => setDispatchResult(null), 3000);
    } finally {
      setAdvancingId(null);
    }
  };

  // ── Determine if resource list should be shown ─────────────────────
  const isTerminalIncident = ['RESOLVED', 'CANCELLED'].includes(incident.status);

  // ── Render ───────────────────────────────────────────────────────────

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.panelTitle}>
          <Truck size={16} />
          <span>Resource Dispatch</span>
        </div>
        <button className={styles.closeBtn} onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      {/* Incident context */}
      <div className={styles.incidentContext}>
        <span className={styles.contextLabel}>Dispatching for</span>
        <span className={styles.contextTracking}>{incident.trackingNumber}</span>
        <span className={styles.contextType}>{incident.incidentType.replace(/_/g, ' ')}</span>
      </div>

      {/* Dispatch result feedback */}
      <AnimatePresence>
        {dispatchResult && (
          <motion.div
            className={dispatchResult === 'success' ? styles.successBanner : styles.errorBanner}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            {dispatchResult === 'success' ? (
              <>
                <CheckCircle2 size={16} />
                <span>{hasNewDispatch ? 'Resource dispatched successfully!' : 'Assigned resources loaded'}</span>
              </>
            ) : (
              <>
                <AlertTriangle size={16} />
                <span>{errorMessage || 'Dispatch failed'}</span>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dispatched Resource Lifecycle Controls */}
      {dispatchedAssignments.length > 0 && (
        <div className={styles.lifecycleSection}>
          <div className={styles.sectionLabel}>
            <Truck size={12} />
            <span>Dispatched Resources — Lifecycle</span>
          </div>
          {dispatchedAssignments.map((a) => {
            const Icon = RESOURCE_ICONS[a.resource.type] || Truck;
            const color = RESOURCE_COLORS[a.resource.type] || '#64748b';
            const lc = a.lifecycle;
            const isAdvancing = advancingId === a.id;

            return (
              <div key={a.id} className={styles.lifecycleCard}>
                <div className={styles.lifecycleCardHeader}>
                  <div className={styles.topCardIcon} style={{ background: `${color}18`, color }}>
                    <Icon size={16} />
                  </div>
                  <div className={styles.topCardContent}>
                    <span className={styles.topCardName}>{a.resource.name}</span>
                    <span className={styles.topCardMeta} style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                      {a.resource.callSign} — {a.resource.type}
                    </span>
                  </div>
                  {a.status === 'COMPLETED' ? (
                    <span style={{ color: '#22c55e', fontSize: '0.75rem', fontWeight: 600 }}>✓ Done</span>
                  ) : lc?.isComplete ? (
                    <span style={{ color: '#22c55e', fontSize: '0.75rem', fontWeight: 600 }}>✓ Complete</span>
                  ) : null}
                </div>

                {lc && a.status === 'ACTIVE' && (
                  <div className={styles.lifecycleProgress}>
                    {/* Step indicator */}
                    <div className={styles.stepBar}>
                      {lc.steps.map((step, i) => {
                        const isPast = i < lc.stepIndex;
                        const isCurrent = i === lc.stepIndex;
                        return (
                          <div
                            key={step.status}
                            className={`${styles.stepDot} ${isPast ? styles.stepDotPast : ''} ${isCurrent ? styles.stepDotCurrent : ''}`}
                            title={step.label}
                          />
                        );
                      })}
                    </div>
                    <div className={styles.lifecycleInfo}>
                      <span className={styles.lifecycleCurrent}>
                        Current: <strong>{lc.currentStepLabel}</strong>
                      </span>
                      <span className={styles.lifecycleStep}>
                        Step {lc.stepIndex + 1} of {lc.totalSteps}
                      </span>
                    </div>
                    {!lc.isComplete && !isTerminalIncident && (
                      <button
                        className={styles.advanceBtn}
                        onClick={() => handleAdvanceLifecycle(a.id)}
                        disabled={isAdvancing}
                      >
                        {isAdvancing ? (
                          <><span className={styles.spinner} /> Advancing...</>
                        ) : (
                          <><Zap size={14} /> {lc.nextActionLabel || 'Advance'}</>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {isTerminalIncident && (
            <div style={{ padding: '0.5rem 0.7rem', borderRadius: 'var(--radius-md)', fontSize: '12px', color: incident.status === 'CANCELLED' ? 'var(--red-400)' : 'var(--green-400)', textAlign: 'center', fontWeight: 600, background: incident.status === 'CANCELLED' ? 'rgba(239,68,68,0.08)' : 'rgba(34,197,94,0.08)', border: `1px solid ${incident.status === 'CANCELLED' ? 'rgba(239,68,68,0.2)' : 'rgba(34,197,94,0.2)'}` }}>
              Incident {incident.status.toLowerCase()} — Lifecycle advancement frozen
            </div>
          )}
          {/* Dispatch another resource button */}
          {!isTerminalIncident && (
          <button
            className={styles.anotherBtn}
            onClick={() => {
              setDispatchResult(null);
              setHasNewDispatch(false);
              // Reload existing dispatched resources first, then show resource list
              getAssignedResourcesWithLifecycle(incident.id)
                .then((result) => {
                  setDispatchedAssignments(result.assignments);
                  loadResources();
                })
                .catch(() => {
                  loadResources();
                });
            }}
          >
            <Truck size={14} /> Dispatch Another Resource
          </button>
          )}
        </div>
      )}

      {/* Top Recommended Resources */}
      {!dispatchResult && !isTerminalIncident && (
        <>
          <div className={styles.sectionLabel}>
            <Zap size={12} />
            <span>Recommended Resources</span>
          </div>

          {isLoading ? (
            <div className={styles.loading}>
              <span className={styles.spinner} />
              Loading resources...
            </div>
          ) : topByCategory.length === 0 ? (
            <div className={styles.empty}>No resources available for dispatch</div>
          ) : (
            <div className={styles.topResources}>
              {topByCategory.map((r) => {
                const Icon = RESOURCE_ICONS[r.type] || Truck;
                const color = RESOURCE_COLORS[r.type] || '#64748b';
                const statusColor = STATUS_COLORS[r.status] || '#64748b';
                return (
                  <motion.div
                    key={r.id}
                    className={`${styles.topCard} ${selectedResource?.id === r.id ? styles.topCardSelected : ''}`}
                    onClick={() => setSelectedResource(r)}
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    style={{ borderColor: selectedResource?.id === r.id ? `${color}60` : undefined }}
                  >
                    <div className={styles.topCardIcon} style={{ background: `${color}18`, color }}>
                      <Icon size={18} />
                    </div>
                    <div className={styles.topCardContent}>
                      <span className={styles.topCardName}>{r.name}</span>
                      <div className={styles.topCardMeta}>
                        <span className={styles.topCardDistance}>
                          <MapPin size={10} />
                          {formatDistance(r.distance)}
                        </span>
                        <span className={styles.topCardStatus} style={{ color: statusColor }}>
                          {r.status}
                        </span>
                      </div>
                      {routeByResourceId.get(r.id) && (
                        <div style={{ fontSize: '0.72rem', color: routeByResourceId.get(r.id)!.isRealRoute ? '#4ade80' : '#64748b', marginTop: '0.2rem' }}>
                          🚗 {routeByResourceId.get(r.id)!.distanceFormatted} — {routeByResourceId.get(r.id)!.durationFormatted}{routeByResourceId.get(r.id)!.isRealRoute ? '' : ' (est.)'}
                        </div>
                      )}
                    </div>
                    {selectedResource?.id === r.id && (
                      <CheckCircle2 size={16} className={styles.selectedCheck} />
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* All available resources */}
          <div className={styles.sectionLabel}>
            <Truck size={12} />
            <span>All Available Resources ({rankedResources.filter(r => r.status === 'AVAILABLE').length})</span>
          </div>

          <div className={styles.resourceList}>
            {rankedResources.filter(r => r.status === 'AVAILABLE').slice(0, 15).map((r) => {
              const Icon = RESOURCE_ICONS[r.type] || Truck;
              const color = RESOURCE_COLORS[r.type] || '#64748b';
              const isExpanded = expandedResource === r.id;

              return (
                <div key={r.id} className={styles.resourceItem}>
                  <div
                    className={styles.resourceRow}
                    onClick={() => {
                      setSelectedResource(r);
                      setExpandedResource(isExpanded ? null : r.id);
                    }}
                  >
                    <div className={styles.resourceIcon} style={{ background: `${color}18`, color }}>
                      <Icon size={14} />
                    </div>
                    <div className={styles.resourceInfo}>
                      <span className={styles.resourceName}>{r.name}</span>
                      <span className={styles.resourceDistance}>{formatDistance(r.distance)}</span>
                    </div>
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </div>

                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        className={styles.resourceDetails}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                      >
                        <p className={styles.resourceAddress}>{r.address}</p>
                        {routeByResourceId.get(r.id) && (
                          <div style={{ fontSize: '0.78rem', color: routeByResourceId.get(r.id)!.isRealRoute ? '#4ade80' : '#94a3b8', marginTop: '0.3rem' }}>
                            🚗 {routeByResourceId.get(r.id)!.distanceFormatted} — {routeByResourceId.get(r.id)!.durationFormatted}{routeByResourceId.get(r.id)!.isRealRoute ? ' (road route)' : ' (estimate)'}
                          </div>
                        )}
                        {r.capabilities && (
                          <div className={styles.capabilityList}>
                            {JSON.parse(r.capabilities).map((c: string) => (
                              <span key={c} className={styles.capabilityTag}>{c}</span>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* Hospital selection for dispatch */}
          {selectedResource && selectedResource.type === 'AMBULANCE' && (
            <div className={styles.hospitalSection}>
              <div className={styles.sectionLabel}>
                <Hospital size={12} />
                <span>Select Hospital (for dispatch)</span>
              </div>
              <div className={styles.hospitalList}>
                {rankedHospitals.length === 0 ? (
                  <div className={styles.empty}>No eligible hospitals available</div>
                ) : (
                  rankedHospitals.slice(0, 6).map((h) => (
                    <div
                      key={h.id}
                      className={`${styles.hospitalItem} ${selectedHospital?.id === h.id ? styles.hospitalSelected : ''}`}
                      onClick={() => setSelectedHospital(h)}
                    >
                      <Hospital size={14} style={{ color: RESOURCE_COLORS.HOSPITAL }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{h.name}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', gap: '0.5rem', marginTop: '2px' }}>
                          <span> beds: {h.availableBeds}/{h.totalBeds}</span>
                          <span> ICU: {h.icuBeds}</span>
                          <span> T{h.traumaLevel}</span>
                        </div>
                      </div>
                      <span className={styles.hospitalDist}>{formatDistance(h.distance)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Dispatch button */}
          {selectedResource && (
            <motion.button
              className={styles.dispatchBtn}
              onClick={handleDispatch}
              disabled={isDispatching || isTerminalIncident || (selectedResource.type === 'AMBULANCE' && !selectedHospital)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              {isDispatching ? (
                <>
                  <span className={styles.spinner} />
                  Dispatching...
                </>
              ) : (
                <>
                  <Truck size={16} />
                  Dispatch {selectedResource.name}
                </>
              )}
            </motion.button>
          )}
        </>
      )}
    </div>
  );
}
