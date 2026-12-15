import { useState, useMemo, useCallback, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  Siren,
  Flame,
  HeartPulse,
  Radiation,
  Building,
  Car,
  Truck,
  MapPin,
  Clock,
  X,
  CheckCircle2,
  Shield,
  Activity,
  Search,
  Radio,
  ChevronRight,
  Droplets,
  Navigation,
} from 'lucide-react';
import { OperationsMap } from './OperationsMap';
import { IncidentTimeline } from './IncidentTimeline';
import { AiTriagePanel } from './AiTriagePanel';
import { DispatchPanel } from './DispatchPanel';
import {
  listIncidents,
  type Incident,
  type IncidentType,
  type IncidentFilters,
} from '../../api/incidentApi';
import {
  advanceResourceLifecycle,
  getAssignedResourcesWithLifecycle,
  getMovementStates,
  type AssignedResourceWithLifecycle,
  type ResourceMovementState,
} from '../../api/resourceApi';
import styles from './CommandCenter.module.css';

// ── Constants ──────────────────────────────────────────────────────────

const TYPE_CONFIG: Record<IncidentType, { label: string; icon: typeof Siren; color: string }> = {
  ROAD_ACCIDENT: { label: 'Road Accident', icon: Car, color: '#f59e0b' },
  FIRE_EXPLOSION: { label: 'Fire / Explosion', icon: Flame, color: '#ef4444' },
  MEDICAL_EMERGENCY: { label: 'Medical Emergency', icon: HeartPulse, color: '#3b82f6' },
  HAZMAT_SPILL: { label: 'Hazmat Spill', icon: Radiation, color: '#a855f7' },
  STRUCTURAL_COLLAPSE: { label: 'Structural Collapse', icon: Building, color: '#64748b' },
};

// Incident status is now driven by resource lifecycle, not manual buttons

const RESOURCE_ICONS: Record<string, typeof Truck> = {
  HOSPITAL: Building,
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
  REPORTED: '#94a3b8',
  TRIAGED: '#eab308',
  DISPATCHED: '#3b82f6',
  EN_ROUTE: '#a855f7',
  ARRIVED: '#22c55e',
  RESOLVED: '#4ade80',
  CANCELLED: '#ef4444',
};

const INCIDENT_STAGES = ['REPORTED', 'TRIAGED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESOLVED'];

const SEVERITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

// ── Component ──────────────────────────────────────────────────────────

interface CommandCenterProps {
  onLogout?: () => void;
}

export function CommandCenter(_props: CommandCenterProps) {
  const location = useLocation();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [filters, setFilters] = useState<IncidentFilters>({});
  const [showDispatch, setShowDispatch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [assignedResources, setAssignedResources] = useState<AssignedResourceWithLifecycle[]>([]);
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const [movements, setMovements] = useState<ResourceMovementState[]>([]);
  const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);
  const [assignedRefreshKey, setAssignedRefreshKey] = useState(0);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);

  // ── Data Fetching ────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    try {
      const activeFilters = Object.fromEntries(
        Object.entries(filters).filter(([, v]) => v && v.trim() !== '')
      ) as IncidentFilters;
      const data = await listIncidents(activeFilters);
      setIncidents(data.incidents);
    } catch {
      // Silently fail
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // ── Computed Data ────────────────────────────────────────────────────

  const sortedIncidents = useMemo(() => {
    let filtered = [...incidents];

    // Apply search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (i) =>
          i.trackingNumber.toLowerCase().includes(q) ||
          i.locationDescription.toLowerCase().includes(q) ||
          i.chiefComplaint.toLowerCase().includes(q)
      );
    }

    return filtered.sort((a, b) => {
      const sevDiff = (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99);
      if (sevDiff !== 0) return sevDiff;
      return new Date(b.reportedTimestamp).getTime() - new Date(a.reportedTimestamp).getTime();
    });
  }, [incidents, searchQuery]);

  const kpis = useMemo(() => {
    const active = incidents.filter((i) => !['RESOLVED', 'CANCELLED'].includes(i.status));
    const critical = active.filter((i) => i.severity === 'CRITICAL').length;
    const awaitingDispatch = active.filter((i) => i.status === 'TRIAGED').length;
    const enRoute = active.filter((i) => ['DISPATCHED', 'EN_ROUTE'].includes(i.status)).length;
    const resolved = incidents.filter((i) => i.status === 'RESOLVED').length;
    return { active: active.length, critical, awaitingDispatch, enRoute, resolved, total: incidents.length };
  }, [incidents]);

  // ── Assigned resources with lifecycle ──────────────────────────────

  const fetchAssignedResources = useCallback(async (incidentId: string) => {
    try {
      const result = await getAssignedResourcesWithLifecycle(incidentId);
      setAssignedResources(result.assignments);
    } catch {
      setAssignedResources([]);
    }
  }, []);

  // ── Movement simulation ──────────────────────────────────────────

  const fetchMovements = useCallback(async (incidentId: string) => {
    try {
      const result = await getMovementStates(incidentId);
      setMovements(result.movements);
    } catch {
      // Movement fetch failure is non-fatal
    }
  }, []);

  // Fetch assigned resources + movements when incident is selected
  useEffect(() => {
    if (selectedIncident) {
      fetchAssignedResources(selectedIncident.id);
      fetchMovements(selectedIncident.id);
      setSelectedAssignmentId(null);
    } else {
      setAssignedResources([]);
      setMovements([]);
      setSelectedAssignmentId(null);
    }
  }, [selectedIncident, fetchAssignedResources, fetchMovements, assignedRefreshKey]);

  // Poll movements every 2 seconds for smooth updates
  useEffect(() => {
    if (!selectedIncident) return;
    const hasMovingResources = movements.some(m => m.moving);
    if (!hasMovingResources) return;
    const interval = setInterval(() => {
      fetchMovements(selectedIncident.id);
    }, 2000);
    return () => clearInterval(interval);
  }, [selectedIncident, movements, fetchMovements]);

  const handleAdvanceLifecycle = async (assignmentId: string) => {
    setAdvancingId(assignmentId);
    try {
      await advanceResourceLifecycle(assignmentId);
      if (selectedIncident) {
        await fetchAssignedResources(selectedIncident.id);
      }
      fetchData(); // refresh incidents
      setTimelineRefreshKey((k) => k + 1); // refresh timeline
    } catch {
      // Error handled silently
    } finally {
      setAdvancingId(null);
    }
  };

  // ── Handlers ─────────────────────────────────────────────────────────

  const handleFilterChange = (key: keyof IncidentFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value || undefined }));
  };

  useEffect(() => {
    const navState = (location.state as { incidentId?: string; openDispatch?: boolean } | null) ?? null;
    if (!navState?.incidentId) return;

    const match = incidents.find((incident) => incident.id === navState.incidentId);
    if (!match) return;

    setSelectedIncident(match);
    setShowDispatch(Boolean(navState.openDispatch));
  }, [incidents, location.state]);

  // ── Render ───────────────────────────────────────────────────────────

  return (
    <div className={styles.commandCenter}>
      {/* ── LEFT COLUMN: KPIs + Incident List ─────────────────────── */}
      <div className={styles.leftColumn}>
        {/* KPI Strip */}
        <div className={styles.kpiStrip}>
          <div className={styles.kpiItem}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(59,130,246,0.15)', color: '#60a5fa' }}>
              <Activity size={16} />
            </div>
            <div>
              <span className={styles.kpiValue}>{kpis.active}</span>
              <span className={styles.kpiLabel}>Active</span>
            </div>
          </div>
          <div className={`${styles.kpiItem} ${kpis.critical > 0 ? styles.kpiAlert : ''}`}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
              <Siren size={16} />
            </div>
            <div>
              <span className={styles.kpiValue}>{kpis.critical}</span>
              <span className={styles.kpiLabel}>Critical</span>
            </div>
          </div>
          <div className={styles.kpiItem}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(234,179,8,0.15)', color: '#fde047' }}>
              <Clock size={16} />
            </div>
            <div>
              <span className={styles.kpiValue}>{kpis.awaitingDispatch}</span>
              <span className={styles.kpiLabel}>Awaiting</span>
            </div>
          </div>
          <div className={styles.kpiItem}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(168,85,247,0.15)', color: '#c084fc' }}>
              <Truck size={16} />
            </div>
            <div>
              <span className={styles.kpiValue}>{kpis.enRoute}</span>
              <span className={styles.kpiLabel}>En Route</span>
            </div>
          </div>
          <div className={styles.kpiItem}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(34,197,94,0.15)', color: '#4ade80' }}>
              <CheckCircle2 size={16} />
            </div>
            <div>
              <span className={styles.kpiValue}>{kpis.resolved}</span>
              <span className={styles.kpiLabel}>Resolved</span>
            </div>
          </div>
        </div>

        {/* Search + Filters */}
        <div className={styles.searchBar}>
          <div className={styles.searchInputWrap}>
            <Search size={14} />
            <input
              type="text"
              placeholder="Search incidents..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.searchInput}
            />
          </div>
          <select
            className={styles.filterSelect}
            value={filters.status || ''}
            onChange={(e) => handleFilterChange('status', e.target.value)}
          >
            <option value="">All Status</option>
            {['REPORTED', 'TRIAGED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESOLVED'].map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ')}</option>
            ))}
          </select>
          <select
            className={styles.filterSelect}
            value={filters.severity || ''}
            onChange={(e) => handleFilterChange('severity', e.target.value)}
          >
            <option value="">All Severity</option>
            {['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            className={styles.filterSelect}
            value={filters.incidentType || ''}
            onChange={(e) => handleFilterChange('incidentType', e.target.value)}
          >
            <option value="">All Types</option>
            {Object.entries(TYPE_CONFIG).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>

        {/* Incident List */}
        <div className={styles.incidentList}>
          {isLoading ? (
            <div className={styles.loadingState}>
              <span className={styles.spinner} /> Loading incidents...
            </div>
          ) : sortedIncidents.length === 0 ? (
            <div className={styles.emptyState}>
              <CheckCircle2 size={28} />
              <span>No incidents found</span>
            </div>
          ) : (
            sortedIncidents.map((inc) => {
              const cfg = TYPE_CONFIG[inc.incidentType];
              const Icon = cfg?.icon ?? AlertTriangle;
              const isSelected = selectedIncident?.id === inc.id;
              return (
                <div
                  key={inc.id}
                  className={`${styles.incidentCard} ${isSelected ? styles.incidentCardSelected : ''} ${inc.severity === 'CRITICAL' ? styles.incidentCardCritical : ''}`}
                  onClick={() => { setSelectedIncident(inc); setShowDispatch(false); }}
                >
                  <div className={styles.incidentCardTop}>
                    <div className={styles.incidentCardType}>
                      <div className={styles.typeIcon} style={{ background: `${cfg?.color}18`, color: cfg?.color }}>
                        <Icon size={14} />
                      </div>
                      <div className={styles.incidentCardInfo}>
                        <span className={styles.incidentTracking}>{inc.trackingNumber}</span>
                        <span className={styles.incidentType}>{cfg?.label}</span>
                      </div>
                    </div>
                    <div className={styles.incidentBadges}>
                      <span className={`${styles.sevBadge} ${styles[`sev${inc.severity}`]}`}>{inc.severity}</span>
                    </div>
                  </div>
                  <div className={styles.incidentCardBottom}>
                    <span className={`${styles.statusDot}`} style={{ background: STATUS_COLORS[inc.status] }} />
                    <span className={styles.incidentStatus}>{inc.status.replace('_', ' ')}</span>
                    <span className={styles.incidentScore}>{inc.triageScore}/100</span>
                    <span className={styles.incidentTime}>
                      <Clock size={10} />
                      {new Date(inc.reportedTimestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ── CENTER COLUMN: Map ────────────────────────────────────── */}
      <div className={styles.centerColumn}>
        <div className={styles.mapContainer}>
          <OperationsMap
            incidents={sortedIncidents}
            onIncidentSelect={setSelectedIncident}
            isLoading={isLoading}
            movements={movements}
            assignedResources={assignedResources}
            selectedAssignmentId={selectedAssignmentId}
          />
        </div>
      </div>

      {/* ── RIGHT COLUMN: Detail / Dispatch Panel ─────────────────── */}
      <div className={styles.rightColumn}>
        <AnimatePresence mode="wait">
          {showDispatch && selectedIncident ? (
            <DispatchPanel
              key="dispatch"
              incident={selectedIncident}
              onClose={() => setShowDispatch(false)}
              onDispatchComplete={() => {
                fetchData();
                setShowDispatch(false);
                setAssignedRefreshKey((k) => k + 1);
                setTimelineRefreshKey((k) => k + 1);
              }}
            />
          ) : selectedIncident ? (
            <motion.div
              key="detail"
              className={styles.detailPanel}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
            >
              {/* Detail Header */}
              <div className={styles.detailHeader}>
                <div className={styles.detailHeaderTop}>
                  <span className={styles.detailLabel}>Incident Detail</span>
                  <button className={styles.closeBtn} onClick={() => setSelectedIncident(null)}>
                    <X size={16} />
                  </button>
                </div>
                <div className={styles.detailTracking}>{selectedIncident.trackingNumber}</div>
              </div>

              <div className={styles.incidentProgress} aria-label={`Incident progress: ${selectedIncident.status.replace('_', ' ')}`}>
                <div className={styles.progressHeader}>
                  <span className={styles.progressTitle}>Response progress</span>
                  <span className={styles.progressCurrent}>{selectedIncident.status.replace('_', ' ')}</span>
                </div>
                <div className={styles.progressStages}>
                  {INCIDENT_STAGES.map((stage, index) => {
                    const currentIndex = INCIDENT_STAGES.indexOf(selectedIncident.status);
                    const isComplete = currentIndex >= 0 && index < currentIndex;
                    const isCurrent = stage === selectedIncident.status;
                    return (
                      <div key={stage} className={`${styles.progressStage} ${isComplete ? styles.progressStageComplete : ''} ${isCurrent ? styles.progressStageCurrent : ''}`}>
                        <span className={styles.progressDot}>{isComplete ? '✓' : index + 1}</span>
                        <span className={styles.progressStageLabel}>{stage.replace('_', ' ')}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Key Info */}
              <div className={styles.detailGrid}>
                <div className={styles.detailField}>
                  <span className={styles.fieldLabel}>Type</span>
                  <span className={styles.fieldValue}>{TYPE_CONFIG[selectedIncident.incidentType]?.label}</span>
                </div>
                <div className={styles.detailField}>
                  <span className={styles.fieldLabel}>Severity</span>
                  <span className={`${styles.sevBadge} ${styles[`sev${selectedIncident.severity}`]}`}>{selectedIncident.severity}</span>
                </div>
                <div className={styles.detailField}>
                  <span className={styles.fieldLabel}>Status</span>
                  <span className={`${styles.statusBadge} ${styles[`sts${selectedIncident.status}`]}`}>{selectedIncident.status.replace('_', ' ')}</span>
                </div>
                <div className={styles.detailField}>
                  <span className={styles.fieldLabel}>Triage</span>
                  <span className={styles.fieldValue}>{selectedIncident.triageScore}/100</span>
                </div>
              </div>

              {/* Location */}
              <div className={styles.detailSection}>
                <span className={styles.sectionTitle}><MapPin size={12} /> Location</span>
                <p className={styles.sectionText}>{selectedIncident.locationDescription}</p>
                <div className={styles.coords}>
                  {selectedIncident.latitude.toFixed(4)}, {selectedIncident.longitude.toFixed(4)}
                </div>
              </div>

              {/* Priority + Triage Reasoning */}
              <div className={styles.detailSection}>
                <span className={styles.sectionTitle}><Shield size={12} /> Triage Assessment</span>
                <div className={styles.detailGrid}>
                  <div className={styles.detailField}>
                    <span className={styles.fieldLabel}>Priority (ESI)</span>
                    <span className={`${styles.sevBadge} ${styles[`sev${selectedIncident.severity}`]}`}>{selectedIncident.priority}</span>
                  </div>
                </div>
                {selectedIncident.triageReasoning && (
                  <div className={styles.triageReasoning}>
                    <span className={styles.reasoningLabel}>Reasoning</span>
                    <p className={styles.reasoningText}>{selectedIncident.triageReasoning}</p>
                  </div>
                )}
              </div>

              {/* Chief Complaint */}
              <div className={styles.detailSection}>
                <span className={styles.sectionTitle}><HeartPulse size={12} /> Chief Complaint</span>
                <p className={styles.sectionText}>{selectedIncident.chiefComplaint}</p>
              </div>

              {/* Recommended Resources */}
              {selectedIncident.recommendedResources && (
                <div className={styles.detailSection}>
                  <span className={styles.sectionTitle}><Truck size={12} /> Recommended Resources</span>
                  <div className={styles.resourceList}>
                    {(() => {
                      try {
                        const resources = JSON.parse(selectedIncident.recommendedResources);
                        if (Array.isArray(resources)) {
                          return resources.map((r: string, i: number) => (
                            <span key={i} className={styles.resourceTag}>{r}</span>
                          ));
                        }
                        return <span className={styles.resourceTag}>{selectedIncident.recommendedResources}</span>;
                      } catch {
                        return <span className={styles.resourceTag}>{selectedIncident.recommendedResources}</span>;
                      }
                    })()}
                  </div>
                </div>
              )}

              {/* Casualties */}
              <div className={styles.detailSection}>
                <span className={styles.sectionTitle}><AlertTriangle size={12} /> Casualties</span>
                <div className={styles.casualtyGrid}>
                  <div className={styles.casualtyItem}>
                    <span className={styles.casualtyValue}>{selectedIncident.casualtyCount}</span>
                    <span className={styles.casualtyLabel}>Total</span>
                  </div>
                  <div className={styles.casualtyItem}>
                    <span className={styles.casualtyValue}>{selectedIncident.unconsciousCount}</span>
                    <span className={styles.casualtyLabel}>Unconscious</span>
                  </div>
                </div>
                <div className={styles.indicatorRow}>
                  {selectedIncident.hasFire && <span className={styles.indicator} style={{ background: 'rgba(239,68,68,0.12)', color: '#fca5a5' }}><Flame size={10} /> Fire</span>}
                  {selectedIncident.hasHazmat && <span className={styles.indicator} style={{ background: 'rgba(168,85,247,0.12)', color: '#c084fc' }}><Radiation size={10} /> Hazmat</span>}
                  {selectedIncident.hasTrauma && <span className={styles.indicator} style={{ background: 'rgba(59,130,246,0.12)', color: '#93c5fd' }}><HeartPulse size={10} /> Trauma</span>}
                  {selectedIncident.hasRoadBlockage && <span className={styles.indicator} style={{ background: 'rgba(245,158,11,0.12)', color: '#fbbf24' }}><Car size={10} /> Road Block</span>}
                </div>
              </div>

              {/* Status — driven by resource lifecycle, not manual buttons */}
              <div className={styles.detailSection}>
                <span className={styles.sectionTitle}><Radio size={12} /> Incident Status</span>
                <p className={styles.statusSyncNote}>
                  Status is synchronized with resource lifecycle. Advance resources below to progress the incident.
                </p>
              </div>

              {/* Dispatch Button — disabled for terminal incidents */}
              {!['RESOLVED', 'CANCELLED'].includes(selectedIncident.status) && (
                <button
                  className={styles.dispatchTrigger}
                  onClick={() => setShowDispatch(true)}
                >
                  <Truck size={16} />
                  <span>Dispatch Resources</span>
                  <ChevronRight size={14} />
                </button>
              )}
              {['RESOLVED', 'CANCELLED'].includes(selectedIncident.status) && (
                <div className={`${styles.terminalBanner} ${selectedIncident.status === 'CANCELLED' ? styles.terminalBannerCancelled : styles.terminalBannerResolved}`}>
                  {selectedIncident.status === 'CANCELLED' ? 'Incident Cancelled — No further actions' : 'Incident Resolved — No further actions'}
                </div>
              )}

              {/* Assigned Resources with Lifecycle */}
              {assignedResources.length > 0 && (
                <div className={styles.detailSection}>
                  <span className={styles.sectionTitle}><Truck size={12} /> Assigned Resources — Lifecycle</span>
                  <div className={styles.lifecycleList}>
                    {assignedResources.map((a) => {
                      const Icon = RESOURCE_ICONS[a.resource.type] || Truck;
                      const color = RESOURCE_COLORS[a.resource.type] || '#64748b';
                      const lc = a.lifecycle;
                      const isTerminal = ['RESOLVED', 'CANCELLED'].includes(selectedIncident.status);
                      const isActive = a.status === 'ACTIVE' && !isTerminal;
                      const isAdvancing = advancingId === a.id;

                      const isRouteSelected = selectedAssignmentId === a.id;

                      return (
                        <div key={a.id} className={`${styles.lifecycleItem} ${isRouteSelected ? styles.lifecycleItemSelected : ''}`} onClick={() => setSelectedAssignmentId(isRouteSelected ? null : a.id)} style={{ cursor: 'pointer' }}>
                          <div className={styles.lifecycleItemHeader}>
                            <div className={styles.typeIcon} style={{ background: `${color}18`, color }}>
                              <Icon size={14} />
                            </div>
                            <div className={styles.lifecycleResourceName}>
                            <span className={styles.lifecycleResourceTitle}>{a.resource.name}</span>
                            <span className={styles.lifecycleResourceMeta}>{a.resource.callSign} — {a.resource.type}</span>
                            {a.resource.type === 'AMBULANCE' && a.hospital && (
                              <span className={styles.lifecycleHospitalDest}>
                                Destination: {a.hospital.name}
                              </span>
                            )}
                          {/* Movement info — only shown when backend reports moving=true */}
                          {(() => {
                            const mv = movements.find(m => m.assignmentId === a.id);
                            if (!mv || !mv.moving) return null;
                            const etaMin = Math.round(mv.eta / 60);
                            const distKm = mv.distanceRemaining.toFixed(1);
                            const phaseLabel = mv.movementPhase === 'TO_HOSPITAL' ? 'Transporting to Hospital' : 'En Route to Incident';
                            const phaseColor = mv.movementPhase === 'TO_HOSPITAL' ? 'var(--amber-400)' : 'var(--blue-400)';
                            return (
                              <div className={styles.movementInfo} style={{ '--phase-color': phaseColor } as React.CSSProperties}>
                                <div className={styles.movementPhaseLabel}>
                                  <Navigation size={10} /> {phaseLabel}
                                </div>
                                <div className={styles.movementMetrics}>
                                  <span>{distKm} km</span>
                                  <span>ETA {etaMin < 1 ? '<1' : etaMin} min</span>
                                  <span>{mv.movementSpeed} km/h</span>
                                </div>
                                <div className={styles.movementProgressBar}>
                                  <div className={styles.movementProgressFill} style={{ width: `${Math.min(mv.progress * 100, 100)}%` }} />
                                </div>
                                <div className={styles.movementSimNote}>Simulated movement</div>
                              </div>
                            );
                          })()}
                          </div>
                          {a.status === 'COMPLETED' ? (
                            <span className={styles.lifecycleCompleted}>✓ Done</span>
                          ) : null}
                        </div>
                          {lc && isActive && (
                            <div style={{ marginTop: '0.4rem' }}>
                              <div className={styles.lifecycleDots}>
                                {lc.steps.map((step, i) => {
                                  const isPast = i < lc.stepIndex;
                                  const isCurrent = i === lc.stepIndex;
                                  return (
                                    <div
                                      key={step.status}
                                      title={`${step.label} — ${step.description}`}
                                      className={`${styles.stepDot} ${isPast ? styles.stepDotPast : ''} ${isCurrent ? styles.stepDotCurrent : ''}`}
                                    />
                                  );
                                })}
                              </div>
                              <div className={styles.lifecycleInfoRow}>
                                <span className={styles.lifecycleCurrentLabel}>Current: <strong>{lc.currentStepLabel}</strong></span>
                                <span className={styles.lifecycleStepLabel}>Step {lc.stepIndex + 1}/{lc.totalSteps}</span>
                              </div>
                              {!isTerminal && !lc.isComplete && (
                                <button
                                  onClick={() => handleAdvanceLifecycle(a.id)}
                                  disabled={isAdvancing}
                                  className={styles.advanceBtn}
                                  style={{ marginTop: 'var(--space-1-5)', opacity: isAdvancing ? 0.6 : 1, cursor: isAdvancing ? 'not-allowed' : 'pointer' }}
                                >
                                  {isAdvancing ? 'Advancing...' : lc.nextActionLabel || 'Advance'}
                                </button>
                              )}
                              {isTerminal && !lc.isComplete && (
                                <div className={styles.lifecycleFrozen}>
                                  Lifecycle frozen — incident {selectedIncident.status.toLowerCase()}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* AI Triage */}
              <div className={styles.detailSection}>
                <AiTriagePanel
                  incidentId={selectedIncident.id}
                  incidentType={selectedIncident.incidentType}
                  onDecisionMade={fetchData}
                />
              </div>

              {/* Timeline */}
              <div className={styles.detailSection}>
                <span className={styles.sectionTitle}><Clock size={12} /> Timeline</span>
                <IncidentTimeline
                  incidentId={selectedIncident.id}
                  currentStatus={selectedIncident.status}
                  refreshKey={timelineRefreshKey}
                />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              className={styles.emptyDetail}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <Shield size={40} style={{ opacity: 0.15 }} />
              <span>Select an incident to view details</span>
              <span className={styles.emptyHint}>Click an incident in the list or on the map</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
