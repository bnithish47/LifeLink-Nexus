import { useEffect, useState, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Clock,
  BarChart3,
  TrendingUp,
  Timer,
  Target,
  Flame,
  HeartPulse,
  Zap,
  Loader2,
  X,
  ClipboardList,
  Siren,
  MapPin,
  Hospital,
  Ambulance,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { AppShell } from '../../shared/components/AppShell';
import {
  getAnalytics,
  type AnalyticsData,
  type AnalyticsFilters,
  type DistributionItem,
} from '../../api/analyticsApi';
import styles from './AnalyticsDashboard.module.css';
import { NotificationCenter } from '../notifications/NotificationCenter';

// ── Constants ─────────────────────────────────────────────────────────────

const TYPE_OPTIONS = [
  { value: 'ROAD_ACCIDENT', label: 'Road Accident' },
  { value: 'FIRE_EXPLOSION', label: 'Fire / Explosion' },
  { value: 'MEDICAL_EMERGENCY', label: 'Medical Emergency' },
  { value: 'HAZMAT_SPILL', label: 'Hazmat Spill' },
  { value: 'STRUCTURAL_COLLAPSE', label: 'Structural Collapse' },
];

const SEVERITY_OPTIONS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const STATUS_OPTIONS = ['REPORTED', 'TRIAGED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESOLVED', 'CANCELLED'];
const PRIORITY_OPTIONS = ['ESI_1', 'ESI_2', 'ESI_3', 'ESI_4', 'ESI_5'];

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f59e0b',
  MEDIUM: '#3b82f6',
  LOW: '#22c55e',
};

const STATUS_COLORS: Record<string, string> = {
  REPORTED: '#3b82f6',
  TRIAGED: '#f59e0b',
  DISPATCHED: '#a855f7',
  EN_ROUTE: '#06b6d4',
  ARRIVED: '#22c55e',
  RESOLVED: '#22c55e',
  CANCELLED: '#ef4444',
};

// ── Component ─────────────────────────────────────────────────────────────

export function AnalyticsDashboard() {
  const { user } = useAuthStore();

  const [data, setData] = useState<AnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const [now, setNow] = useState(new Date());

  // ── Clock ──────────────────────────────────────────────────────────

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  // ── Data Fetching ──────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const activeFilters = Object.fromEntries(
        Object.entries(filters).filter(([, v]) => v && v.trim() !== '')
      ) as AnalyticsFilters;
      const result = await getAnalytics(activeFilters);
      setData(result);
    } catch {
      setError('Failed to load analytics data.');
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Handlers ───────────────────────────────────────────────────────

  const handleFilterChange = (key: keyof AnalyticsFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value || undefined }));
  };

  const handleClearFilters = () => {
    setFilters({});
  };

  const hasActiveFilters = Object.values(filters).some((v) => v && v.trim() !== '');

  // ── Max values for bar chart normalization ─────────────────────────

  const maxSeverity = useMemo(() => {
    if (!data) return 1;
    return Math.max(...data.severityDistribution.map((d) => d.count), 1);
  }, [data]);

  const maxType = useMemo(() => {
    if (!data) return 1;
    return Math.max(...data.typeDistribution.map((d) => d.count), 1);
  }, [data]);

  const maxTimeline = useMemo(() => {
    if (!data) return 1;
    return Math.max(...data.timelineOverTime.map((d) => d.count), 1);
  }, [data]);

  const maxHotspot = useMemo(() => {
    if (!data) return 1;
    return Math.max(...data.locationHotspots.map((d) => d.count), 1);
  }, [data]);

  // ── Render ─────────────────────────────────────────────────────────

  return (
    <AppShell activeRoute="/analytics">
      <div className={styles.mainContent}>
        {/* Header */}
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Operations Analytics</p>
            <h1 className={styles.headerTitle}><BarChart3 size={24} /> Analytics Dashboard</h1>
          </div>
          <div className={styles.headerRight}>
            <div className={styles.clockBox}>
              <Clock size={14} />
              <span>{now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span className={styles.clockTime}>{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            </div>
            <NotificationCenter />
            <div className={styles.userBox}>
              <div className={styles.userAvatar}>{user?.name?.charAt(0) ?? 'O'}</div>
              <div className={styles.userInfo}>
                <span className={styles.userName}>{user?.name ?? 'Operator'}</span>
                <span className={styles.userRole}>{user?.role ?? 'GUEST'}</span>
              </div>
            </div>
          </div>
        </header>

        {/* ── Filters ──────────────────────────────────────────────── */}
        <div className={styles.filterBar}>
          <div className={styles.filterGroup}>
            <span className={styles.filterLabel}>From</span>
            <input
              type="date"
              className={styles.filterInput}
              value={filters.dateFrom || ''}
              onChange={(e) => handleFilterChange('dateFrom', e.target.value)}
            />
          </div>
          <div className={styles.filterGroup}>
            <span className={styles.filterLabel}>To</span>
            <input
              type="date"
              className={styles.filterInput}
              value={filters.dateTo || ''}
              onChange={(e) => handleFilterChange('dateTo', e.target.value)}
            />
          </div>
          <div className={styles.filterGroup}>
            <span className={styles.filterLabel}>Type</span>
            <select
              className={styles.filterSelect}
              value={filters.incidentType || ''}
              onChange={(e) => handleFilterChange('incidentType', e.target.value)}
            >
              <option value="">All Types</option>
              {TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className={styles.filterGroup}>
            <span className={styles.filterLabel}>Severity</span>
            <select
              className={styles.filterSelect}
              value={filters.severity || ''}
              onChange={(e) => handleFilterChange('severity', e.target.value)}
            >
              <option value="">All</option>
              {SEVERITY_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className={styles.filterGroup}>
            <span className={styles.filterLabel}>Status</span>
            <select
              className={styles.filterSelect}
              value={filters.status || ''}
              onChange={(e) => handleFilterChange('status', e.target.value)}
            >
              <option value="">All</option>
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </select>
          </div>
          <div className={styles.filterGroup}>
            <span className={styles.filterLabel}>Priority</span>
            <select
              className={styles.filterSelect}
              value={filters.priority || ''}
              onChange={(e) => handleFilterChange('priority', e.target.value)}
            >
              <option value="">All</option>
              {PRIORITY_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          {hasActiveFilters && (
            <button onClick={handleClearFilters} className={styles.clearFiltersBtn}>
              <X size={14} /> Clear Filters
            </button>
          )}
        </div>

        {/* ── Loading / Error ─────────────────────────────────────── */}
        {isLoading ? (
          <div className={styles.loadingState}>
            <Loader2 size={20} className={styles.spinner} /> Loading analytics…
          </div>
        ) : error ? (
          <div className={styles.errorState}>
            <AlertTriangle size={18} /> {error}
          </div>
        ) : !data ? (
          <div className={styles.emptyState}>
            <BarChart3 size={32} /> No analytics data available.
          </div>
        ) : (
          <>
            {/* ── KPI Cards ──────────────────────────────────────── */}
            <section className={styles.kpiGrid}>
              <KPICard
                icon={<ClipboardList size={20} />}
                iconBg="rgba(59,130,246,0.15)"
                iconColor="#60a5fa"
                value={data.kpis.totalIncidents}
                label="Total Incidents"
              />
              <KPICard
                icon={<AlertTriangle size={20} />}
                iconBg="rgba(245,158,11,0.15)"
                iconColor="#fbbf24"
                value={data.kpis.activeIncidents}
                label="Active Incidents"
                sub={data.kpis.criticalIncidents > 0 ? `${data.kpis.criticalIncidents} critical` : undefined}
                subColor="#f87171"
              />
              <KPICard
                icon={<CheckIcon />}
                iconBg="rgba(34,197,94,0.15)"
                iconColor="#4ade80"
                value={data.kpis.resolvedIncidents}
                label="Resolved"
                sub={`${data.kpis.resolutionRate}% rate`}
                subColor="#4ade80"
              />
              <KPICard
                icon={<HeartPulse size={20} />}
                iconBg="rgba(239,68,68,0.15)"
                iconColor="#f87171"
                value={data.kpis.totalCasualties}
                label="Total Casualties"
                sub={data.kpis.totalUnconscious > 0 ? `${data.kpis.totalUnconscious} unconscious` : undefined}
                subColor="#f87171"
              />
              <KPICard
                icon={<Timer size={20} />}
                iconBg="rgba(6,182,212,0.15)"
                iconColor="#22d3ee"
                value={data.kpis.avgResponseTimeMinutes !== null ? `${data.kpis.avgResponseTimeMinutes}` : '—'}
                label="Avg Response (min)"
              />
              <KPICard
                icon={<Ambulance size={20} />}
                iconBg="rgba(168,85,247,0.15)"
                iconColor="#c084fc"
                value={data.kpis.avgDispatchTimeMinutes !== null ? `${data.kpis.avgDispatchTimeMinutes}` : '—'}
                label="Avg Dispatch (min)"
              />
              <KPICard
                icon={<Hospital size={20} />}
                iconBg="rgba(34,197,94,0.15)"
                iconColor="#4ade80"
                value={data.kpis.avgResolutionTimeMinutes !== null ? `${data.kpis.avgResolutionTimeMinutes}` : '—'}
                label="Avg Resolution (min)"
              />
              <KPICard
                icon={<TrendingUp size={20} />}
                iconBg="rgba(168,85,247,0.15)"
                iconColor="#c084fc"
                value={data.kpis.avgTriageScore}
                label="Avg Triage Score"
                sub="/100"
                subColor="#64748b"
              />
              <KPICard
                icon={<Zap size={20} />}
                iconBg="rgba(245,158,11,0.15)"
                iconColor="#fbbf24"
                value={`${data.kpis.resourceUtilizationPct}%`}
                label="Resource Utilization"
                sub={`${data.kpis.resourcesDispatched}/${data.kpis.totalResources} dispatched`}
                subColor="#64748b"
              />
              <KPICard
                icon={<Flame size={20} />}
                iconBg="rgba(239,68,68,0.15)"
                iconColor="#f87171"
                value={data.kpis.criticalIncidents}
                label="Critical Incidents"
                sub={data.kpis.cancelledIncidents > 0 ? `${data.kpis.cancelledIncidents} cancelled` : undefined}
                subColor="#64748b"
              />
            </section>

            {/* ── Charts Row 1 ─────────────────────────────────── */}
            <div className={styles.chartsGrid}>
              {/* Severity Distribution */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><AlertTriangle size={16} /> Severity Distribution</h3>
                </div>
                <BarChart items={data.severityDistribution} max={maxSeverity} />
              </div>

              {/* Type Distribution */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><Siren size={16} /> Incident Types</h3>
                </div>
                <BarChart items={data.typeDistribution} max={maxType} />
              </div>

              {/* Status Distribution (donut) */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><Activity size={16} /> Status Distribution</h3>
                  <span className={styles.panelTag}>{data.kpis.totalIncidents} total</span>
                </div>
                <DonutChart
                  items={data.statusDistribution.map((s) => ({
                    label: s.label,
                    count: s.count,
                    color: STATUS_COLORS[s.label] || '#64748b',
                  }))}
                  total={data.kpis.totalIncidents}
                />
              </div>

              {/* Priority Distribution */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><Target size={16} /> Priority Distribution</h3>
                </div>
                <BarChart
                  items={data.priorityDistribution.map((p) => ({
                    label: p.label,
                    count: p.count,
                    color: PRIORITY_COLORS[p.label] || '#64748b',
                  }))}
                  max={Math.max(...data.priorityDistribution.map((p) => p.count), 1)}
                />
              </div>

              {/* Timeline Over Time */}
              <div className={`${styles.panel} ${styles.panelFull}`}>
                <div className={styles.panelHeader}>
                  <h3><BarChart3 size={16} /> Incidents Over Time</h3>
                  <span className={styles.panelTag}>{data.timelineOverTime.length} days</span>
                </div>
                <TimelineChart items={data.timelineOverTime} max={maxTimeline} />
              </div>

              {/* Response Performance */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><Timer size={16} /> Response Performance</h3>
                </div>
                <ResponsePerformance perf={data.responsePerformance} />
              </div>

              {/* Resource Utilization */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><Zap size={16} /> Resource Utilization</h3>
                  <span className={styles.panelTag}>{data.kpis.totalResources} total</span>
                </div>
                <ResourceUtilizationChart items={data.resourceUtilization} />
              </div>

              {/* Hospital Capacity */}
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h3><Hospital size={16} /> Hospital Capacity</h3>
                  <span className={styles.panelTag}>{data.hospitalMetrics.activeHospitals} active</span>
                </div>
                <HospitalCapacityChart metrics={data.hospitalMetrics} />
              </div>

              {/* Location Hotspots */}
              <div className={`${styles.panel} ${styles.panelFull}`}>
                <div className={styles.panelHeader}>
                  <h3><MapPin size={16} /> Location Hotspots</h3>
                  <span className={styles.panelTag}>Top locations</span>
                </div>
                <LocationHotspots items={data.locationHotspots} max={maxHotspot} />
              </div>

              {/* Recent Incidents */}
              <div className={`${styles.panel} ${styles.panelFull}`}>
                <div className={styles.panelHeader}>
                  <h3><ClipboardList size={16} /> Recent Incidents</h3>
                  <span className={styles.panelTag}>{data.recentIncidents.length} shown</span>
                </div>
                <RecentIncidentsTable incidents={data.recentIncidents} />
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

// ── Sub-Components ──────────────────────────────────────────────────────────

function KPICard({ icon, iconBg, iconColor, value, label, sub, subColor }: {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  value: string | number;
  label: string;
  sub?: string;
  subColor?: string;
}) {
  return (
    <motion.div className={styles.kpiCard} whileHover={{ y: -2 }}>
      <div className={styles.kpiIcon} style={{ background: iconBg, color: iconColor }}>{icon}</div>
      <div className={styles.kpiContent}>
        <span className={styles.kpiValue}>{value}</span>
        <span className={styles.kpiLabel}>{label}</span>
        {sub && <span className={styles.kpiSub} style={{ color: subColor }}>{sub}</span>}
      </div>
    </motion.div>
  );
}

function CheckIcon() {
  return <Target size={20} />;
}

const PRIORITY_COLORS: Record<string, string> = {
  ESI_1: '#ef4444',
  ESI_2: '#f59e0b',
  ESI_3: '#3b82f6',
  ESI_4: '#22c55e',
  ESI_5: '#64748b',
};

function BarChart({ items, max }: { items: DistributionItem[]; max: number }) {
  return (
    <div className={styles.barChart}>
      {items.map((item) => (
        <div key={item.label} className={styles.barRow}>
          <span className={styles.barLabel}>{item.label.replace('_', ' ')}</span>
          <div className={styles.barTrack}>
            <motion.div
              className={styles.barFill}
              style={{ background: item.color || '#3b82f6' }}
              initial={{ width: 0 }}
              animate={{ width: `${(item.count / max) * 100}%` }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
            />
          </div>
          <span className={styles.barCount}>{item.count}</span>
        </div>
      ))}
      {items.length === 0 && (
        <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.8rem' }}>
          No data available
        </div>
      )}
    </div>
  );
}

function DonutChart({ items, total }: { items: { label: string; count: number; color: string }[]; total: number }) {
  const segments = useMemo(() => {
    let cumulative = 0;
    return items.map((item) => {
      const pct = total > 0 ? (item.count / total) * 100 : 0;
      const start = cumulative;
      cumulative += pct;
      return { ...item, start, pct };
    });
  }, [items, total]);

  const gradientParts = segments.map(
    (s) => `${s.color} ${s.start}% ${s.start + s.pct}%`
  ).join(', ');

  return (
    <div className={styles.donutContainer}>
      <div
        className={styles.donut}
        style={{
          background: items.length > 0
            ? `conic-gradient(${gradientParts})`
            : 'rgba(2,6,23,0.5)',
        }}
      >
        <div className={styles.donutCenter}>
          <div className={styles.donutCenterValue}>{total}</div>
          <div className={styles.donutCenterLabel}>incidents</div>
        </div>
      </div>
      <div className={styles.donutLegend}>
        {items.map((item) => (
          <div key={item.label} className={styles.legendItem}>
            <span className={styles.legendDot} style={{ background: item.color }} />
            <span>{item.label.replace('_', ' ')}</span>
            <span className={styles.legendCount}>{item.count}</span>
          </div>
        ))}
        {items.length === 0 && (
          <div style={{ color: '#64748b', fontSize: '0.8rem' }}>No data</div>
        )}
      </div>
    </div>
  );
}

function TimelineChart({ items, max }: { items: { date: string; count: number }[]; max: number }) {
  if (items.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.85rem' }}>
        No timeline data available
      </div>
    );
  }

  return (
    <div className={styles.timelineChart} style={{ paddingBottom: '1.5rem' }}>
      {items.map((item) => {
        const height = max > 0 ? (item.count / max) * 100 : 0;
        const dateLabel = item.date.slice(5); // MM-DD
        return (
          <div key={item.date} className={styles.timelineBar} style={{ height: `${Math.max(height, 4)}%` }}>
            <span className={styles.timelineBarValue}>{item.count}</span>
            <span className={styles.timelineBarLabel}>{dateLabel}</span>
          </div>
        );
      })}
    </div>
  );
}

function ResponsePerformance({ perf }: {
  perf: { avgMinutes: number | null; fastestMinutes: number | null; slowestMinutes: number | null; withinTarget: number; outsideTarget: number; targetMinutes: number };
}) {
  const total = perf.withinTarget + perf.outsideTarget;
  const withinPct = total > 0 ? (perf.withinTarget / total) * 100 : 0;
  const outsidePct = total > 0 ? (perf.outsideTarget / total) * 100 : 0;

  return (
    <>
      <div className={styles.perfGrid}>
        <div className={styles.perfCard}>
          <div className={styles.perfValue} style={{ color: '#22d3ee' }}>
            {perf.avgMinutes !== null ? perf.avgMinutes : '—'}
          </div>
          <div className={styles.perfLabel}>Avg (min)</div>
        </div>
        <div className={styles.perfCard}>
          <div className={styles.perfValue} style={{ color: '#4ade80' }}>
            {perf.fastestMinutes !== null ? perf.fastestMinutes : '—'}
          </div>
          <div className={styles.perfLabel}>Fastest (min)</div>
        </div>
        <div className={styles.perfCard}>
          <div className={styles.perfValue} style={{ color: '#f87171' }}>
            {perf.slowestMinutes !== null ? perf.slowestMinutes : '—'}
          </div>
          <div className={styles.perfLabel}>Slowest (min)</div>
        </div>
      </div>
      {total > 0 && (
        <>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '0.4rem' }}>
            Within {perf.targetMinutes} min target
          </div>
          <div className={styles.perfBar}>
            <div className={styles.perfBarSegment} style={{ background: '#22c55e', width: `${withinPct}%` }} />
            <div className={styles.perfBarSegment} style={{ background: '#ef4444', width: `${outsidePct}%` }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem', fontSize: '0.7rem' }}>
            <span style={{ color: '#4ade80' }}>✓ {perf.withinTarget} within target</span>
            <span style={{ color: '#f87171' }}>✗ {perf.outsideTarget} outside</span>
          </div>
        </>
      )}
      {total === 0 && (
        <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.8rem' }}>
          No response time data yet — dispatch a resource to generate metrics
        </div>
      )}
    </>
  );
}

function ResourceUtilizationChart({ items }: {
  items: { type: string; available: number; dispatched: number; total: number }[];
}) {
  if (items.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.8rem' }}>
        No resource data available
      </div>
    );
  }

  return (
    <div className={styles.resBar}>
      {items.map((item) => {
        const availPct = item.total > 0 ? (item.available / item.total) * 100 : 0;
        const busyPct = item.total > 0 ? ((item.total - item.available) / item.total) * 100 : 0;
        return (
          <div key={item.type} className={styles.resRow}>
            <span className={styles.resTypeLabel}>{item.type.replace('_', ' ')}</span>
            <div className={styles.resStack}>
              <div className={styles.resAvail} style={{ width: `${availPct}%` }} />
              <div className={styles.resBusy} style={{ width: `${busyPct}%` }} />
            </div>
            <div className={styles.resCounts}>
              <span className={styles.resCount} style={{ color: '#4ade80' }}>{item.available}</span>
              <span className={styles.resCount} style={{ color: '#fbbf24' }}>{item.dispatched}</span>
              <span className={styles.resCount} style={{ color: '#64748b' }}>/ {item.total}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LocationHotspots({ items, max }: { items: { location: string; count: number; avgSeverity: string }[]; max: number }) {
  if (items.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.8rem' }}>
        No location data available
      </div>
    );
  }

  return (
    <div className={styles.hotspotList}>
      {items.map((item, i) => (
        <div key={item.location} className={styles.hotspotItem}>
          <span className={styles.hotspotRank}>{i + 1}</span>
          <div className={styles.hotspotInfo}>
            <span className={styles.hotspotName}>{item.location}</span>
            <span className={styles.hotspotMeta}>Avg severity: {item.avgSeverity}</span>
          </div>
          <div style={{ flex: 1, maxWidth: '200px' }}>
            <div className={styles.barTrack}>
              <motion.div
                className={styles.barFill}
                style={{ background: SEVERITY_COLORS[item.avgSeverity] || '#64748b' }}
                initial={{ width: 0 }}
                animate={{ width: `${(item.count / max) * 100}%` }}
                transition={{ duration: 0.5, delay: i * 0.05 }}
              />
            </div>
          </div>
          <span className={styles.hotspotCount}>{item.count}</span>
        </div>
      ))}
    </div>
  );
}

function RecentIncidentsTable({ incidents }: {
  incidents: { id: string; trackingNumber: string; incidentType: string; severity: string; status: string; triageScore: number; locationDescription: string; reportedTimestamp: string }[];
}) {
  if (incidents.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.85rem' }}>
        No incidents to display
      </div>
    );
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Tracking #</th>
            <th>Type</th>
            <th>Severity</th>
            <th>Status</th>
            <th>Triage</th>
            <th>Location</th>
            <th>Reported</th>
          </tr>
        </thead>
        <tbody>
          {incidents.map((inc) => (
            <tr key={inc.id}>
              <td style={{ fontWeight: 700, color: '#e2e8f0' }}>{inc.trackingNumber}</td>
              <td>{inc.incidentType.replace('_', ' ')}</td>
              <td><span className={`${styles.sevBadge} ${styles[`sev${inc.severity}`]}`}>{inc.severity}</span></td>
              <td><span className={`${styles.statusBadge} ${styles[`sts${inc.status}`]}`}>{inc.status.replace('_', ' ')}</span></td>
              <td>{inc.triageScore}/100</td>
              <td style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{inc.locationDescription}</td>
              <td>{new Date(inc.reportedTimestamp).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HospitalCapacityChart({ metrics }: {
  metrics: {
    totalHospitals: number;
    activeHospitals: number;
    totalBeds: number;
    availableBeds: number;
    totalIcuBeds: number;
    availableIcuBeds: number;
    avgTraumaLevel: number | null;
  };
}) {
  const bedUtilizationPct = metrics.totalBeds > 0
    ? Math.round(((metrics.totalBeds - metrics.availableBeds) / metrics.totalBeds) * 100)
    : 0;
  const icuUtilizationPct = metrics.totalIcuBeds > 0
    ? Math.round(((metrics.totalIcuBeds - metrics.availableIcuBeds) / metrics.totalIcuBeds) * 100)
    : 0;

  return (
    <div className={styles.resBar}>
      <div className={styles.resRow}>
        <span className={styles.resTypeLabel}>Hospitals</span>
        <div className={styles.resStack}>
          <div className={styles.resAvail} style={{ width: `${metrics.activeHospitals > 0 ? (metrics.activeHospitals / metrics.totalHospitals) * 100 : 0}%` }} />
          <div className={styles.resBusy} style={{ width: `${metrics.totalHospitals > 0 ? ((metrics.totalHospitals - metrics.activeHospitals) / metrics.totalHospitals) * 100 : 0}%` }} />
        </div>
        <div className={styles.resCounts}>
          <span className={styles.resCount} style={{ color: '#4ade80' }}>{metrics.activeHospitals}</span>
          <span className={styles.resCount} style={{ color: '#64748b' }}>/ {metrics.totalHospitals}</span>
        </div>
      </div>
      <div className={styles.resRow}>
        <span className={styles.resTypeLabel}>Bed Occupancy</span>
        <div className={styles.resStack}>
          <div className={styles.resAvail} style={{ width: `${100 - bedUtilizationPct}%` }} />
          <div className={styles.resBusy} style={{ width: `${bedUtilizationPct}%` }} />
        </div>
        <div className={styles.resCounts}>
          <span className={styles.resCount} style={{ color: '#4ade80' }}>{metrics.availableBeds}</span>
          <span className={styles.resCount} style={{ color: '#fbbf24' }}>{metrics.totalBeds - metrics.availableBeds}</span>
          <span className={styles.resCount} style={{ color: '#64748b' }}>/ {metrics.totalBeds}</span>
        </div>
      </div>
      <div className={styles.resRow}>
        <span className={styles.resTypeLabel}>ICU Beds</span>
        <div className={styles.resStack}>
          <div className={styles.resAvail} style={{ width: `${100 - icuUtilizationPct}%` }} />
          <div className={styles.resBusy} style={{ width: `${icuUtilizationPct}%` }} />
        </div>
        <div className={styles.resCounts}>
          <span className={styles.resCount} style={{ color: '#4ade80' }}>{metrics.availableIcuBeds}</span>
          <span className={styles.resCount} style={{ color: '#fbbf24' }}>{metrics.totalIcuBeds - metrics.availableIcuBeds}</span>
          <span className={styles.resCount} style={{ color: '#64748b' }}>/ {metrics.totalIcuBeds}</span>
        </div>
      </div>
      {metrics.avgTraumaLevel !== null && (
        <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#94a3b8' }}>
          Avg Trauma Level: <span style={{ color: '#e2e8f0', fontWeight: 700 }}>Level {metrics.avgTraumaLevel}</span>
        </div>
      )}
    </div>
  );
}
