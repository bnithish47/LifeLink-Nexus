import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ShieldCheck,
  Users,
  AlertTriangle,
  Siren,
  Flame,
  MapPin,
  Clock,
  Stethoscope,
  Truck,
  X,
  CheckCircle2,
  Send,
  SquareCheck,
  Droplets,
  Eye,
  Navigation,
  ClipboardList,
} from 'lucide-react';

import {
  listIncidents,
  type Incident,
} from '../../api/incidentApi';
import {
  listResources,
  getResourceById,
  dispatchResource,
  completeDispatch,
  type Resource,
  type ResourceFilters,
} from '../../api/resourceApi';
import {
  matchResources,
  formatDistance,
  haversineDistance,
  type GeoResource,
} from '../../shared/geoUtils';
import { DEMO_RESOURCES } from '../../shared/demoData';
import { AppShell } from '../../shared/components/AppShell';
import { NotificationCenter } from '../notifications/NotificationCenter';
import styles from './ResourceManagementPage.module.css';

// ── Config ────────────────────────────────────────────────────────────────

const RESOURCE_TYPE_CONFIG: Record<string, { label: string; icon: typeof Stethoscope; color: string }> = {
  HOSPITAL: { label: 'Hospital', icon: Stethoscope, color: '#22c55e' },
  AMBULANCE: { label: 'Ambulance', icon: Truck, color: '#3b82f6' },
  POLICE: { label: 'Police', icon: ShieldCheck, color: '#8b5cf6' },
  FIRE_STATION: { label: 'Fire Station', icon: Flame, color: '#ef4444' },
  BLOOD_BANK: { label: 'Blood Bank', icon: Droplets, color: '#ec4899' },
};

const STATUS_OPTIONS = ['AVAILABLE', 'DISPATCHED', 'MAINTENANCE', 'OFFLINE'] as const;
const TYPE_OPTIONS = ['HOSPITAL', 'AMBULANCE', 'POLICE', 'FIRE_STATION', 'BLOOD_BANK'] as const;

// ── Component ─────────────────────────────────────────────────────────────

export function ResourceManagementPage() {


  const [resources, setResources] = useState<Resource[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [_error, setError] = useState<string | null>(null);
  const [selectedResource, setSelectedResource] = useState<Resource | null>(null);
  const [filters, setFilters] = useState<ResourceFilters>({});
  const [now, setNow] = useState(new Date());

  // Dispatch state
  const [selectedIncidentForDispatch, setSelectedIncidentForDispatch] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchSuccess, setDispatchSuccess] = useState<string | null>(null);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);

  // ── Clock ──────────────────────────────────────────────────────────

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  // ── Data Fetching ──────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    try {
      const activeFilters = Object.fromEntries(
        Object.entries(filters).filter(([, v]) => v && v.trim() !== '')
      ) as ResourceFilters;

      const [resourceData, incidentData] = await Promise.allSettled([
        listResources(activeFilters),
        listIncidents({}),
      ]);

      if (resourceData.status === 'fulfilled') {
        // Merge DB resources with demo resources for full dataset
        const dbIds = new Set(resourceData.value.resources.map((r) => r.id));
        const demoAsResources: Resource[] = DEMO_RESOURCES.filter((r) => !dbIds.has(r.id)).map((r) => ({
          ...r,
          callSign: r.id,
          phone: null,
          capabilities: r.capabilities ? JSON.stringify(r.capabilities) : null,
          hospitalId: null,
          hospital: null,
          status: r.status as Resource['status'],
          type: r.type as Resource['type'],
          incidentsAssigned: [],
          dispatchAssignments: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }));
        setResources([...resourceData.value.resources, ...demoAsResources]);
      } else {
        // Fallback: use demo data if API fails
        setResources(DEMO_RESOURCES.map((r) => ({
          ...r,
          callSign: r.id,
          phone: null,
          capabilities: r.capabilities ? JSON.stringify(r.capabilities) : null,
          hospitalId: null,
          hospital: null,
          status: r.status as Resource['status'],
          type: r.type as Resource['type'],
          incidentsAssigned: [],
          dispatchAssignments: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })));
      }

      if (incidentData.status === 'fulfilled') {
        setIncidents(incidentData.value.incidents);
      }
    } catch {
      setError('Connection error.');
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // ── Computed Data ──────────────────────────────────────────────────

  const kpis = useMemo(() => {
    const total = resources.length;
    const available = resources.filter((r) => r.status === 'AVAILABLE').length;
    const dispatched = resources.filter((r) => r.status === 'DISPATCHED').length;
    const offline = resources.filter((r) => r.status === 'MAINTENANCE' || r.status === 'OFFLINE').length;
    return { total, available, dispatched, offline };
  }, [resources]);

  // Recommendations for selected resource (if linked to an incident)
  const recommendations = useMemo(() => {
    if (!selectedResource) return [];
    // Find active incidents and match resources
    const activeIncidents = incidents.filter((i) => !['RESOLVED', 'CANCELLED'].includes(i.status));
    const results: { incident: Incident; recs: GeoResource[] }[] = [];
    for (const inc of activeIncidents.slice(0, 3)) {
      const recs = matchResources(
        inc.incidentType, inc.severity, inc.latitude, inc.longitude,
        DEMO_RESOURCES, 5,
      );
      const isRecommended = recs.some((r) => r.id === selectedResource.id);
      if (isRecommended) {
        results.push({ incident: inc, recs });
      }
    }
    return results;
  }, [selectedResource, incidents]);

  // Active incidents for dispatch dropdown
  const activeIncidents = useMemo(() => {
    return incidents.filter((i) => !['RESOLVED', 'CANCELLED'].includes(i.status));
  }, [incidents]);

  // ── Handlers ───────────────────────────────────────────────────────

  const handleFilterChange = (key: keyof ResourceFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value || undefined }));
  };

  const handleClearFilters = () => {
    setFilters({});
  };

  const handleSelectResource = async (res: Resource) => {
    try {
      const { resource } = await getResourceById(res.id);
      setSelectedResource(resource);
      setSelectedIncidentForDispatch('');
      setDispatchSuccess(null);
      setDispatchError(null);
    } catch {
      setSelectedResource(res);
    }
  };

  const handleDispatch = async () => {
    if (!selectedResource || !selectedIncidentForDispatch) return;

    const incident = incidents.find((i) => i.id === selectedIncidentForDispatch);
    if (!incident) return;

    // Find the nearest hospital from both DB and demo data
    const dbHospital = resources.find((r) => r.type === 'HOSPITAL' && r.status !== 'OFFLINE');
    const demoHospitals = DEMO_RESOURCES.filter((r) => r.type === 'HOSPITAL');
    let nearestHospitalId = '';
    let nearestHospitalName = '';
    let minDist = Infinity;

    // Check DB hospitals first
    if (dbHospital) {
      const dist = haversineDistance(incident.latitude, incident.longitude, dbHospital.latitude, dbHospital.longitude);
      minDist = dist;
      nearestHospitalId = dbHospital.id;
      nearestHospitalName = dbHospital.name;
    }
    // Also check demo hospitals (use their ID if they exist in DB, otherwise find nearest DB hospital)
    for (const h of demoHospitals) {
      const dist = haversineDistance(incident.latitude, incident.longitude, h.latitude, h.longitude);
      if (dist < minDist) {
        minDist = dist;
        nearestHospitalId = h.id;
        nearestHospitalName = h.name;
      }
    }
    // If the selected hospital is only in demo data, use the nearest DB hospital instead
    const hospitalInDb = resources.find((r) => r.id === nearestHospitalId && r.type === 'HOSPITAL');
    if (!hospitalInDb && dbHospital) {
      nearestHospitalId = dbHospital.id;
      nearestHospitalName = dbHospital.name;
    }

    setIsDispatching(true);
    setDispatchError(null);
    setDispatchSuccess(null);
    try {
      await dispatchResource({
        resourceId: selectedResource.id,
        incidentId: selectedIncidentForDispatch,
        hospitalId: nearestHospitalId,
      });
      setDispatchSuccess(`${selectedResource.name} dispatched to ${incident.trackingNumber} via ${nearestHospitalName}`);
      setShowConfirmModal(false);
      // Refresh resource data
      const { resource } = await getResourceById(selectedResource.id);
      setSelectedResource(resource);
      fetchData();
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setIsDispatching(false);
    }
  };

  const handleCompleteDispatch = async () => {
    if (!selectedResource?.dispatchAssignments?.length) return;
    const activeAssignment = selectedResource.dispatchAssignments.find((a) => a.status === 'ACTIVE');
    if (!activeAssignment) return;

    setIsCompleting(true);
    setDispatchError(null);
    setDispatchSuccess(null);
    try {
      await completeDispatch(activeAssignment.id);
      setDispatchSuccess('Dispatch completed. Resource is now available.');
      const { resource } = await getResourceById(selectedResource.id);
      setSelectedResource(resource);
      fetchData();
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Failed to complete dispatch.');
    } finally {
      setIsCompleting(false);
    }
  };

  const hasActiveFilters = Object.values(filters).some((v) => v && v.trim() !== '');

  // ── Render ─────────────────────────────────────────────────────────

  return (
    <AppShell activeRoute="/resources">
      <div className={styles.mainContent} id="resources">
        {/* Header */}
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Emergency Operations Center</p>
            <h1 className={styles.headerTitle}>
              <Users size={24} /> Resource & Dispatch Management
            </h1>
          </div>
          <div className={styles.headerRight}>
            <div className={styles.clockBox}>
              <Clock size={14} />
              <span>{now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span className={styles.clockTime}>{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            </div>
            <NotificationCenter />
            <Link to="/report-emergency" className={styles.emergencyBtn}><Siren size={16} /> Report Emergency</Link>
          </div>
        </header>

        {/* KPIs */}
        <section className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(59,130,246,0.15)', color: '#60a5fa' }}><Users size={20} /></div>
            <div className={styles.kpiContent}>
              <span className={styles.kpiValue}>{kpis.total}</span>
              <span className={styles.kpiLabel}>Total Resources</span>
            </div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(34,197,94,0.15)', color: '#4ade80' }}><CheckCircle2 size={20} /></div>
            <div className={styles.kpiContent}>
              <span className={styles.kpiValue}>{kpis.available}</span>
              <span className={styles.kpiLabel}>Available</span>
            </div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(59,130,246,0.15)', color: '#93c5fd' }}><Send size={20} /></div>
            <div className={styles.kpiContent}>
              <span className={styles.kpiValue}>{kpis.dispatched}</span>
              <span className={styles.kpiLabel}>Dispatched</span>
            </div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiIcon} style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}><AlertTriangle size={20} /></div>
            <div className={styles.kpiContent}>
              <span className={styles.kpiValue}>{kpis.offline}</span>
              <span className={styles.kpiLabel}>Offline/Maint.</span>
            </div>
          </div>
        </section>

        {/* Resources Panel */}
        <section className={styles.panel} id="resource-list">
          <div className={styles.panelHeader}>
            <h3><Truck size={16} /> Emergency Resources</h3>
            <span className={styles.panelCount}>{resources.length} resources</span>
          </div>

          {/* Filters */}
          <div className={styles.filterBar}>
            <input
              type="text"
              placeholder="Search by name, ID, or location..."
              className={styles.searchInput}
              value={filters.search || ''}
              onChange={(e) => handleFilterChange('search', e.target.value)}
            />
            <select
              className={styles.filterSelect}
              value={filters.type || ''}
              onChange={(e) => handleFilterChange('type', e.target.value)}
            >
              <option value="">All Types</option>
              {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{RESOURCE_TYPE_CONFIG[t]?.label ?? t}</option>)}
            </select>
            <select
              className={styles.filterSelect}
              value={filters.status || ''}
              onChange={(e) => handleFilterChange('status', e.target.value)}
            >
              <option value="">All Statuses</option>
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </select>
            <select
              className={styles.filterSelect}
              value={filters.location || ''}
              onChange={(e) => handleFilterChange('location', e.target.value)}
            >
              <option value="">All Locations</option>
              <option value="Central">Central Mysuru</option>
              <option value="JSS">JSS Campus</option>
              <option value="Hebbal">Hebbal</option>
              <option value="Vani">Vani Vilas Mohalla</option>
              <option value="Saraswathipuram">Saraswathipuram</option>
              <option value="Lashkar">Lashkar Mohalla</option>
            </select>
            {hasActiveFilters && (
              <button onClick={handleClearFilters} className={styles.clearFiltersBtn}>Clear</button>
            )}
          </div>

          {/* Resource Grid */}
          {isLoading ? (
            <div className={styles.loadingState}>
              <span className={styles.spinner} /> Loading resources...
            </div>
          ) : resources.length === 0 ? (
            <div className={styles.emptyState}>
              <Truck size={32} />
              <p>No resources found matching your criteria.</p>
            </div>
          ) : (
            <div className={styles.resourceGrid}>
              {resources.map((res) => {
                const cfg = RESOURCE_TYPE_CONFIG[res.type] ?? RESOURCE_TYPE_CONFIG.AMBULANCE;
                const Icon = cfg.icon;
                const activeDispatch = res.dispatchAssignments?.find((a) => a.status === 'ACTIVE');
                return (
                  <div
                    key={res.id}
                    className={`${styles.resourceCard} ${selectedResource?.id === res.id ? styles.selected : ''}`}
                    onClick={() => handleSelectResource(res)}
                  >
                    <div className={styles.resourceCardHeader}>
                      <div className={styles.resourceCardInfo}>
                        <div className={styles.resourceCardIcon} style={{ background: `${cfg.color}18`, color: cfg.color }}>
                          <Icon size={16} />
                        </div>
                        <div>
                          <div className={styles.resourceCardName}>{res.name}</div>
                          <div className={styles.resourceCardCallSign}>{res.callSign}</div>
                        </div>
                      </div>
                      <span className={`${styles.statusBadge} ${styles[`sts${res.status}`]}`}>{res.status}</span>
                    </div>
                    <div className={styles.resourceCardBody}>
                      <div className={styles.resourceCardRow}>
                        <span className={styles.resourceCardLabel}>Type</span>
                        <span className={styles.resourceCardValue}>{cfg.label}</span>
                      </div>
                      <div className={styles.resourceCardRow}>
                        <span className={styles.resourceCardLabel}>Location</span>
                        <span className={styles.resourceCardValue}>{res.address.split(',').slice(-2).join(',').trim()}</span>
                      </div>
                      {res.hospital && (
                        <div className={styles.resourceCardRow}>
                          <span className={styles.resourceCardLabel}>Hospital</span>
                          <span className={styles.resourceCardValue}>{res.hospital.name}</span>
                        </div>
                      )}
                      {activeDispatch && (
                        <div className={styles.resourceCardAssignment}>
                          <Send size={10} /> Assigned to {activeDispatch.incident?.trackingNumber}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* DEMO DATA Badge */}
        <div style={{ textAlign: 'center', padding: '0.5rem', fontSize: '0.75rem', color: '#fbbf24', opacity: 0.6 }}>
          DEMO DATA — All resource availability is simulated for academic demonstration.
        </div>
      </div>

      {/* ── Detail Panel ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {selectedResource && (
          <>
            <motion.div
              className={styles.detailOverlay}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedResource(null)}
            />
            <motion.aside
              className={styles.detailPanel}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            >
              <div className={styles.detailHeader}>
                <h2>Resource Details</h2>
                <button className={styles.closeBtn} onClick={() => setSelectedResource(null)}>
                  <X size={18} />
                </button>
              </div>

              <div className={styles.detailBody}>
                {/* Resource Identity */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.6rem', borderRadius: '0.7rem', background: `${RESOURCE_TYPE_CONFIG[selectedResource.type]?.color ?? '#3b82f6'}10`, border: `1px solid ${RESOURCE_TYPE_CONFIG[selectedResource.type]?.color ?? '#3b82f6'}20` }}>
                  <div style={{ display: 'grid', placeItems: 'center', width: '2.2rem', height: '2.2rem', borderRadius: '0.5rem', background: `${RESOURCE_TYPE_CONFIG[selectedResource.type]?.color ?? '#3b82f6'}18`, color: RESOURCE_TYPE_CONFIG[selectedResource.type]?.color ?? '#3b82f6' }}>
                    {(() => { const Cfg = RESOURCE_TYPE_CONFIG[selectedResource.type] ?? RESOURCE_TYPE_CONFIG.AMBULANCE; return <Cfg.icon size={18} />; })()}
                  </div>
                  <div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#e2e8f0' }}>{selectedResource.name}</div>
                    <div style={{ fontSize: '0.75rem', fontFamily: "'SF Mono', monospace", color: '#64748b' }}>{selectedResource.callSign}</div>
                  </div>
                  <span className={`${styles.statusBadge} ${styles[`sts${selectedResource.status}`]}`} style={{ marginLeft: 'auto' }}>{selectedResource.status}</span>
                </div>

                {/* Basic Info */}
                <div className={styles.detailSection}>
                  <span className={styles.detailSectionTitle}><MapPin size={13} /> Information</span>
                  <div className={styles.detailRow}>
                    <div className={styles.detailField}>
                      <span className={styles.detailFieldLabel}>Type</span>
                      <span className={styles.detailFieldValue}>{RESOURCE_TYPE_CONFIG[selectedResource.type]?.label}</span>
                    </div>
                    <div className={styles.detailField}>
                      <span className={styles.detailFieldLabel}>Location</span>
                      <span className={styles.detailFieldValue}>{selectedResource.address}</span>
                    </div>
                  </div>
                  {selectedResource.hospital && (
                    <div className={styles.detailRow} style={{ marginTop: '0.4rem' }}>
                      <div className={styles.detailField}>
                        <span className={styles.detailFieldLabel}>Hospital</span>
                        <span className={styles.detailFieldValue}>{selectedResource.hospital.name}</span>
                      </div>
                      {selectedResource.phone && (
                        <div className={styles.detailField}>
                          <span className={styles.detailFieldLabel}>Phone</span>
                          <span className={styles.detailFieldValue}>{selectedResource.phone}</span>
                        </div>
                      )}
                    </div>
                  )}
                  <div className={styles.detailRow} style={{ marginTop: '0.4rem' }}>
                    <div className={styles.detailField}>
                      <span className={styles.detailFieldLabel}>Coordinates</span>
                      <span className={styles.detailFieldValue} style={{ fontFamily: "'SF Mono', monospace", fontSize: '0.78rem' }}>
                        {selectedResource.latitude.toFixed(4)}, {selectedResource.longitude.toFixed(4)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Capabilities */}
                {selectedResource.capabilities && (
                  <div className={styles.detailSection}>
                    <span className={styles.detailSectionTitle}><Eye size={13} /> Capabilities</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                      {(() => {
                        try {
                          const caps: string[] = JSON.parse(selectedResource.capabilities);
                          return caps.map((cap) => (
                            <span key={cap} style={{ padding: '0.2rem 0.5rem', borderRadius: '999px', background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.15)', fontSize: '0.72rem', fontWeight: 600, color: '#86efac' }}>{cap}</span>
                          ));
                        } catch {
                          return <span className={styles.detailText}>{selectedResource.capabilities}</span>;
                        }
                      })()}
                    </div>
                  </div>
                )}

                {/* Recommended for Incidents */}
                {recommendations.length > 0 && (
                  <div className={styles.detailSection}>
                    <span className={styles.detailSectionTitle}><Siren size={13} /> Recommended For</span>
                    <div className={styles.recList}>
                      {recommendations.map(({ incident }) => (
                        <div key={incident.id} className={styles.recItem}>
                          <div className={styles.recItemContent}>
                            <div className={styles.recItemHeader}>
                              <span className={styles.recItemName}>{incident.trackingNumber}</span>
                              <span className={styles.recDistance}>{formatDistance(haversineDistance(selectedResource.latitude, selectedResource.longitude, incident.latitude, incident.longitude))}</span>
                            </div>
                            <div className={styles.recMeta}>
                              <span className={`${styles.statusBadge} ${styles[`sev${incident.severity}`]}`}>{incident.severity}</span>
                              <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{incident.incidentType.replace(/_/g, ' ')}</span>
                            </div>
                            <div className={styles.recReason}>Based on {incident.incidentType.replace(/_/g, ' ').toLowerCase()}, {incident.severity} severity, and proximity.</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Dispatch Workflow */}
                {selectedResource.status === 'AVAILABLE' && (
                  <div className={styles.dispatchSection}>
                    <div className={styles.dispatchTitle}><Send size={14} /> Dispatch Resource</div>
                    {dispatchSuccess && <div className={styles.dispatchSuccessMsg}>{dispatchSuccess}</div>}
                    {dispatchError && <div className={styles.dispatchErrorMsg}>{dispatchError}</div>}
                    <select
                      className={styles.incidentSelect}
                      value={selectedIncidentForDispatch}
                      onChange={(e) => setSelectedIncidentForDispatch(e.target.value)}
                    >
                      <option value="">Select an incident to dispatch to...</option>
                      {activeIncidents.map((inc) => (
                        <option key={inc.id} value={inc.id}>
                          {inc.trackingNumber} — {inc.incidentType.replace(/_/g, ' ')} ({inc.severity})
                        </option>
                      ))}
                    </select>
                    <button
                      className={styles.dispatchBtn}
                      disabled={!selectedIncidentForDispatch || isDispatching}
                      onClick={() => setShowConfirmModal(true)}
                    >
                      {isDispatching ? <><span className={styles.spinner} /> Dispatching...</> : <><Send size={14} /> Dispatch</>}
                    </button>
                  </div>
                )}

                {/* Complete Dispatch */}
                {selectedResource.status === 'DISPATCHED' && selectedResource.dispatchAssignments?.some((a) => a.status === 'ACTIVE') && (
                  <div className={styles.dispatchSection}>
                    <div className={styles.dispatchTitle}><SquareCheck size={14} /> Complete Dispatch</div>
                    {dispatchSuccess && <div className={styles.dispatchSuccessMsg}>{dispatchSuccess}</div>}
                    {dispatchError && <div className={styles.dispatchErrorMsg}>{dispatchError}</div>}
                    <p className={styles.detailText} style={{ marginBottom: '0.5rem' }}>
                      Mark this resource as available. The resource will return to service.
                    </p>
                    <button
                      className={styles.completeBtn}
                      disabled={isCompleting}
                      onClick={handleCompleteDispatch}
                    >
                      {isCompleting ? <><span className={styles.spinner} /> Completing...</> : <><CheckCircle2 size={14} /> Complete & Return to Service</>}
                    </button>
                  </div>
                )}

                {/* Current Assignment */}
                {selectedResource.dispatchAssignments?.filter((a) => a.status === 'ACTIVE').map((assignment) => (
                  <div key={assignment.id} className={styles.detailSection}>
                    <span className={styles.detailSectionTitle}><Navigation size={13} /> Current Assignment</span>
                    <div className={styles.assignmentItem}>
                      <div className={styles.assignmentInfo}>
                        <span className={styles.assignmentTracking}>{assignment.incident?.trackingNumber}</span>
                        <span className={styles.assignmentTime}>Dispatched: {new Date(assignment.dispatchedAt).toLocaleString()}</span>
                      </div>
                      <span className={`${styles.assignmentStatus} ${styles[`ast${assignment.status}`]}`}>{assignment.status}</span>
                    </div>
                  </div>
                ))}

                {/* Assignment History */}
                {selectedResource.dispatchAssignments && selectedResource.dispatchAssignments.length > 0 && (
                  <div className={styles.detailSection}>
                    <span className={styles.detailSectionTitle}><Clock size={13} /> Assignment History</span>
                    <div className={styles.assignmentHistory}>
                      {selectedResource.dispatchAssignments.map((a) => (
                        <div key={a.id} className={styles.assignmentItem}>
                          <div className={styles.assignmentInfo}>
                            <span className={styles.assignmentTracking}>{a.incident?.trackingNumber ?? 'N/A'}</span>
                            <span className={styles.assignmentTime}>
                              {new Date(a.dispatchedAt).toLocaleDateString()}
                              {a.completedAt && ` → ${new Date(a.completedAt).toLocaleDateString()}`}
                            </span>
                          </div>
                          <span className={`${styles.assignmentStatus} ${styles[`ast${a.status}`]}`}>{a.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Active Incidents Assigned */}
                {selectedResource.incidentsAssigned && selectedResource.incidentsAssigned.length > 0 && (
                  <div className={styles.detailSection}>
                    <span className={styles.detailSectionTitle}><ClipboardList size={13} /> Assigned Incidents</span>
                    <div className={styles.assignmentHistory}>
                      {selectedResource.incidentsAssigned.map((inc) => (
                        <div key={inc.id} className={styles.assignmentItem}>
                          <div className={styles.assignmentInfo}>
                            <span className={styles.assignmentTracking}>{inc.trackingNumber}</span>
                            <span className={styles.assignmentTime}>{inc.incidentType.replace(/_/g, ' ')}</span>
                          </div>
                          <span className={`${styles.statusBadge} ${styles[`sev${inc.severity}`]}`}>{inc.severity}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Timestamps */}
                <div className={styles.detailSection}>
                  <span className={styles.detailSectionTitle}><Clock size={13} /> Timestamps</span>
                  <div className={styles.detailRow}>
                    <div className={styles.detailField}>
                      <span className={styles.detailFieldLabel}>Created</span>
                      <span className={styles.detailFieldValue} style={{ fontSize: '0.78rem' }}>{new Date(selectedResource.createdAt).toLocaleString()}</span>
                    </div>
                    <div className={styles.detailField}>
                      <span className={styles.detailFieldLabel}>Updated</span>
                      <span className={styles.detailFieldValue} style={{ fontSize: '0.78rem' }}>{new Date(selectedResource.updatedAt).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ── Confirm Dispatch Modal ───────────────────────────────────── */}
      <AnimatePresence>
        {showConfirmModal && selectedResource && (
          <motion.div
            className={styles.modalOverlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowConfirmModal(false)}
          >
            <motion.div
              className={styles.modalCard}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className={styles.modalTitle}>
                <Send size={18} color="#22c55e" /> Confirm Dispatch
              </h3>
              <div className={styles.modalBody}>
                Dispatch <strong>{selectedResource.name}</strong> ({selectedResource.callSign}) to{' '}
                <strong>{incidents.find((i) => i.id === selectedIncidentForDispatch)?.trackingNumber}</strong>?
                <br /><br />
                The resource status will change to <strong>DISPATCHED</strong> and the incident status will be updated accordingly.
              </div>
              <div className={styles.modalActions}>
                <button className={styles.modalCancelBtn} onClick={() => setShowConfirmModal(false)}>Cancel</button>
                <button className={styles.modalConfirmBtn} disabled={isDispatching} onClick={handleDispatch}>
                  {isDispatching ? 'Dispatching...' : 'Confirm Dispatch'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
