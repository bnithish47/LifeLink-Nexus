import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Zap,
  MapPinned,
  ClipboardList,
  BarChart3,
  Clock,
  Radio,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Siren,
  Truck,
  Navigation,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { apiClient } from '../../api/client';
import { listIncidents, type Incident } from '../../api/incidentApi';
import { listResources, type Resource } from '../../api/resourceApi';
import { AppShell } from '../../shared/components/AppShell';
import { NotificationCenter } from '../notifications/NotificationCenter';
import styles from './DashboardPage.module.css';

interface HealthStatus {
  status: string;
  subsystems?: {
    database: string;
    apiGateway: string;
    authEngine: string;
  };
}

export function DashboardPage() {
  const { user } = useAuthStore();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    apiClient.get<HealthStatus>('/health')
      .then((res) => setHealth(res))
      .catch(() => setHealth({ status: 'degraded' }));

    listIncidents({}).then((data) => setIncidents(data.incidents)).catch(() => {});
    listResources({}).then((data) => setResources(data.resources)).catch(() => {});
  }, []);

  // ── Computed Stats ──────────────────────────────────────────────

  const activeIncidents = incidents.filter((i) => !['RESOLVED', 'CANCELLED'].includes(i.status));
  const criticalCount = activeIncidents.filter((i) => i.severity === 'CRITICAL').length;
  const triagedCount = activeIncidents.filter((i) => i.status === 'TRIAGED').length;
  const dispatchedCount = activeIncidents.filter((i) => ['DISPATCHED', 'EN_ROUTE'].includes(i.status)).length;
  const resolvedCount = incidents.filter((i) => i.status === 'RESOLVED').length;

  const totalResources = resources.length;
  const availableResources = resources.filter((r) => r.status === 'AVAILABLE').length;
  const busyResources = resources.filter((r) => r.status === 'DISPATCHED').length;
  const offlineResources = resources.filter((r) => r.status === 'MAINTENANCE' || r.status === 'OFFLINE').length;

  // ── Stat Cards ─────────────────────────────────────────────────

  const stats = [
    { label: 'Active Incidents', value: activeIncidents.length, icon: ClipboardList, color: '#3b82f6' },
    { label: 'Critical', value: criticalCount, icon: Zap, color: '#ef4444' },
    { label: 'En Route', value: dispatchedCount, icon: Navigation, color: '#a855f7' },
    { label: 'Resolved', value: resolvedCount, icon: CheckCircle2, color: '#22c55e' },
  ];

  const resourceStats = [
    { label: 'Available', value: availableResources, color: '#22c55e', total: totalResources },
    { label: 'Dispatched', value: busyResources, color: '#f59e0b', total: totalResources },
    { label: 'Offline', value: offlineResources, color: '#ef4444', total: totalResources },
  ];

  return (
    <AppShell activeRoute="/overview">
      <div className={styles.mainContent}>
        {/* Header */}
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>
              Operations Center • {user ? user.role : 'GUEST'} ACCESS
            </p>
            <h1>Welcome, {user ? user.name : 'Operator'}</h1>
          </div>
          <div className={styles.headerRight}>
            <div className={styles.clockBox}>
              <Radio size={14} />
              <span className={styles.apiStatus} style={{
                color: health?.subsystems?.database === 'healthy' ? '#4ade80' : '#fbbf24',
              }}>
                API {health?.subsystems?.database === 'healthy' ? 'Online' : 'Starting'}
              </span>
            </div>
            <div className={styles.clockBox}>
              <Clock size={14} />
              <span>{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            </div>
            <NotificationCenter />
            <Link to="/report-emergency" className={styles.emergencyBtn}>
              <Siren size={14} /> Report Emergency
            </Link>
          </div>
        </header>

        {/* KPI Strip */}
        <section className={styles.statsGrid}>
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <motion.article key={stat.label} className={styles.statCard} whileHover={{ y: -3 }}>
                <div className={styles.statIcon} style={{ background: `${stat.color}18`, color: stat.color }}>
                  <Icon size={18} />
                </div>
                <div className={styles.statContent}>
                  <strong className={styles.statValue}>{stat.value}</strong>
                  <span className={styles.statLabel}>{stat.label}</span>
                </div>
              </motion.article>
            );
          })}
        </section>

        {/* Resource Status Strip */}
        <section className={styles.resourceStatusStrip}>
          <div className={styles.resourceStatusHeader}>
            <Truck size={14} />
            <span>Resource Status</span>
            <span className={styles.resourceTotal}>{totalResources} total</span>
          </div>
          <div className={styles.resourceBar}>
            {resourceStats.map((rs) => (
              <div
                key={rs.label}
                className={styles.resourceBarSegment}
                style={{
                  width: `${rs.total > 0 ? (rs.value / rs.total) * 100 : 0}%`,
                  background: rs.color,
                }}
                title={`${rs.label}: ${rs.value}`}
              />
            ))}
          </div>
          <div className={styles.resourceLegend}>
            {resourceStats.map((rs) => (
              <span key={rs.label} className={styles.resourceLegendItem}>
                <span className={styles.resourceDot} style={{ background: rs.color }} />
                {rs.label}: {rs.value}
              </span>
            ))}
          </div>
        </section>

        {/* Quick Access Cards */}
        <section className={styles.contentGrid}>
          <Link to="/dashboard" className={styles.quickActionCard}>
            <div className={styles.quickActionIcon} style={{ background: 'rgba(59,130,246,0.12)', color: '#60a5fa' }}>
              <ShieldCheck size={22} />
            </div>
            <div>
              <div className={styles.quickActionTitle}>Command Center</div>
              <div className={styles.quickActionDesc}>Full operations view with map, dispatch, and lifecycle management</div>
            </div>
          </Link>

          <Link to="/report-emergency" className={styles.quickActionCard}>
            <div className={styles.quickActionIcon} style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171' }}>
              <Zap size={22} />
            </div>
            <div>
              <div className={styles.quickActionTitle}>Report Emergency</div>
              <div className={styles.quickActionDesc}>Submit a new emergency report with location and triage</div>
            </div>
          </Link>

          <Link to="/resources" className={styles.quickActionCard}>
            <div className={styles.quickActionIcon} style={{ background: 'rgba(34,197,94,0.12)', color: '#4ade80' }}>
              <MapPinned size={22} />
            </div>
            <div>
              <div className={styles.quickActionTitle}>Resources</div>
              <div className={styles.quickActionDesc}>Manage ambulances, hospitals, police, and fire stations</div>
            </div>
          </Link>

          <Link to="/analytics" className={styles.quickActionCard}>
            <div className={styles.quickActionIcon} style={{ background: 'rgba(59,130,246,0.12)', color: '#60a5fa' }}>
              <BarChart3 size={22} />
            </div>
            <div>
              <div className={styles.quickActionTitle}>Analytics</div>
              <div className={styles.quickActionDesc}>View incident trends, response metrics, and coverage data</div>
            </div>
          </Link>

          <Link to="/simulator" className={styles.quickActionCard}>
            <div className={styles.quickActionIcon} style={{ background: 'rgba(168,85,247,0.12)', color: '#c084fc' }}>
              <Activity size={22} />
            </div>
            <div>
              <div className={styles.quickActionTitle}>Simulator</div>
              <div className={styles.quickActionDesc}>Run demo scenarios through the complete emergency workflow</div>
            </div>
          </Link>
        </section>

        {/* Two-column layout: Recent Incidents + System Status */}
        <section className={styles.twoColumn}>
          {/* Recent Incidents */}
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <h3><ClipboardList size={16} /> Recent Incidents</h3>
              <span className={styles.panelCount}>{incidents.length} total</span>
            </div>
            {incidents.length === 0 ? (
              <div className={styles.emptyState}>
                <ClipboardList size={28} style={{ opacity: 0.3 }} />
                <span>No incidents reported yet</span>
                <Link to="/report-emergency" className={styles.emptyAction}>
                  <Siren size={14} /> Report First Emergency
                </Link>
              </div>
            ) : (
              <div className={styles.incidentList}>
                {incidents.slice(0, 8).map((inc) => {
                  const severityColors: Record<string, string> = {
                    CRITICAL: '#ef4444',
                    HIGH: '#f59e0b',
                    MEDIUM: '#3b82f6',
                    LOW: '#22c55e',
                  };
                  const statusColors: Record<string, string> = {
                    REPORTED: '#94a3b8',
                    TRIAGED: '#fbbf24',
                    DISPATCHED: '#3b82f6',
                    EN_ROUTE: '#a855f7',
                    ARRIVED: '#22c55e',
                    RESOLVED: '#4ade80',
                    CANCELLED: '#ef4444',
                  };
                  return (
                    <div key={inc.id} className={styles.incidentRow}>
                      <div className={styles.incidentDot} style={{ background: severityColors[inc.severity] || '#94a3b8' }} />
                      <div className={styles.incidentInfo}>
                        <span className={styles.incidentTracking}>{inc.trackingNumber}</span>
                        <span className={styles.incidentLocation}>{inc.locationDescription}</span>
                      </div>
                      <span className={styles.severityBadge} style={{ background: `${severityColors[inc.severity]}18`, color: severityColors[inc.severity] }}>
                        {inc.severity}
                      </span>
                      <span className={styles.statusBadge} style={{ background: `${statusColors[inc.status]}18`, color: statusColors[inc.status] }}>
                        {inc.status.replace('_', ' ')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* System Status */}
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <h3><Activity size={16} /> System Status</h3>
            </div>
            <div className={styles.systemStatusList}>
              <div className={styles.systemStatusItem}>
                <div className={styles.systemStatusLabel}>
                  <Radio size={14} style={{ color: health?.subsystems?.database === 'healthy' ? '#4ade80' : '#fbbf24' }} />
                  <span>API Server</span>
                </div>
                <span className={styles.systemStatusValue} style={{ color: health?.subsystems?.database === 'healthy' ? '#4ade80' : '#fbbf24' }}>
                  {health?.subsystems?.database === 'healthy' ? 'Online' : 'Starting'}
                </span>
              </div>
              <div className={styles.systemStatusItem}>
                <div className={styles.systemStatusLabel}>
                  <ShieldCheck size={14} style={{ color: health?.subsystems?.authEngine === 'healthy' ? '#4ade80' : '#fbbf24' }} />
                  <span>Auth Engine</span>
                </div>
                <span className={styles.systemStatusValue} style={{ color: health?.subsystems?.authEngine === 'healthy' ? '#4ade80' : '#fbbf24' }}>
                  {health?.subsystems?.authEngine === 'healthy' ? 'Healthy' : 'Starting'}
                </span>
              </div>
              <div className={styles.systemStatusItem}>
                <div className={styles.systemStatusLabel}>
                  <AlertTriangle size={14} style={{ color: '#3b82f6' }} />
                  <span>Active Incidents</span>
                </div>
                <span className={styles.systemStatusValue} style={{ color: '#3b82f6' }}>
                  {activeIncidents.length}
                </span>
              </div>
              <div className={styles.systemStatusItem}>
                <div className={styles.systemStatusLabel}>
                  <CheckCircle2 size={14} style={{ color: '#22c55e' }} />
                  <span>Resources Available</span>
                </div>
                <span className={styles.systemStatusValue} style={{ color: '#22c55e' }}>
                  {availableResources} / {totalResources}
                </span>
              </div>
              <div className={styles.systemStatusItem}>
                <div className={styles.systemStatusLabel}>
                  <Truck size={14} style={{ color: '#a855f7' }} />
                  <span>Currently Dispatched</span>
                </div>
                <span className={styles.systemStatusValue} style={{ color: '#a855f7' }}>
                  {busyResources}
                </span>
              </div>
            </div>

            {/* Recent Activity Summary */}
            <div className={styles.activitySummary}>
              <span className={styles.activitySummaryTitle}>Activity Summary</span>
              <div className={styles.activitySummaryRow}>
                <span className={styles.activityLabel}>
                  <Siren size={12} /> Triaged (awaiting dispatch)
                </span>
                <span className={styles.activityValue} style={{ color: '#fbbf24' }}>{triagedCount}</span>
              </div>
              <div className={styles.activitySummaryRow}>
                <span className={styles.activityLabel}>
                  <Navigation size={12} /> En Route
                </span>
                <span className={styles.activityValue} style={{ color: '#a855f7' }}>{dispatchedCount}</span>
              </div>
              <div className={styles.activitySummaryRow}>
                <span className={styles.activityLabel}>
                  <CheckCircle2 size={12} /> Resolved
                </span>
                <span className={styles.activityValue} style={{ color: '#22c55e' }}>{resolvedCount}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
