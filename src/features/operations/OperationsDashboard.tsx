import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { CommandCenter } from './CommandCenter';
import {
  ShieldCheck,
  LogOut,
  LayoutGrid,
  ClipboardList,
  Users,
  BellRing,
  Activity,
  Siren,
  MapPin,
  Clock,
  Radio,
  BarChart3,
  Play,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { apiClient } from '../../api/client';
import { NotificationCenter } from '../notifications/NotificationCenter';
import styles from './OperationsDashboard.module.css';

// ── Health Status ────────────────────────────────────────────────────────

interface HealthStatus {
  status: string;
  subsystems?: { database: string; apiGateway: string; authEngine: string };
}

// ── Component ────────────────────────────────────────────────────────────

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, logout, isAuthenticated } = useAuthStore();

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [now, setNow] = useState(new Date());

  // ── Clock ──────────────────────────────────────────────────────────

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  // ── Health Check ───────────────────────────────────────────────────

  const fetchHealth = useCallback(async () => {
    try {
      const data = await apiClient.get<HealthStatus>('/health');
      setHealth(data);
    } catch {
      setHealth({ status: 'degraded' });
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 30000);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  // ── Handlers ───────────────────────────────────────────────────────

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleRefresh = () => {
    fetchHealth();
  };

  // ── Render ─────────────────────────────────────────────────────────

  return (
    <div className={styles.page}>
      {/* ── Sidebar ──────────────────────────────────────────────────── */}
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <ShieldCheck size={20} />
          <span>LifeLink <em>Nexus</em></span>
        </div>
        <nav className={styles.navList}>
          <a className={styles.active} href="#top"><LayoutGrid size={18} /> Overview</a>
          <Link to="/report-emergency" className={styles.navEmergency}><Siren size={18} /> Report Emergency</Link>
          <a href="#incidents" className={styles.navLink}><ClipboardList size={18} /> Incidents</a>
          <a href="#map" className={styles.navLink}><MapPin size={18} /> Operations Map</a>
          <Link to="/resources" className={styles.navLink}><Users size={18} /> Resources</Link>
          <Link to="/analytics" className={styles.navLink}><BarChart3 size={18} /> Analytics</Link>
          <Link to="/simulator" className={styles.navLink}><Play size={18} /> Simulator</Link>
          <a href="#alerts" className={styles.navLink}><BellRing size={18} /> Alerts</a>
        </nav>
        <div className={styles.sidebarFooter}>
          <button onClick={handleRefresh} className={styles.refreshBtn}><Radio size={14} /> Refresh Data</button>
          {isAuthenticated && (
            <button onClick={handleLogout} className={styles.signOutBtn}><LogOut size={16} /> Sign out</button>
          )}
          <Link to="/" className={styles.linkBtn}>Back to landing</Link>
        </div>
      </aside>

      {/* ── Main ─────────────────────────────────────────────────────── */}
      <main className={styles.main} id="top">
        {/* ── Header ───────────────────────────────────────────────── */}
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Emergency Operations Center</p>
            <h1 className={styles.headerTitle}>
              <ShieldCheck size={24} /> LifeLink Nexus Command
            </h1>
          </div>
          <div className={styles.headerRight}>
            <div className={styles.clockBox}>
              <Clock size={14} />
              <span>{now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span className={styles.clockTime}>{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            </div>
            <div className={`${styles.statusPill} ${health?.subsystems?.database === 'healthy' ? styles.statusOnline : styles.statusInit}`}>
              <Activity size={14} /> System: {health?.subsystems?.database === 'healthy' ? 'Online' : 'Initializing'}
            </div>
            <NotificationCenter />
            <div className={styles.userBox}>
              <div className={styles.userAvatar}>{user?.name?.charAt(0) ?? 'O'}</div>
              <div className={styles.userInfo}>
                <span className={styles.userName}>{user?.name ?? 'Operator'}</span>
                <span className={styles.userRole}>{user?.role ?? 'GUEST'}</span>
              </div>
            </div>
            <Link to="/report-emergency" className={styles.emergencyBtn}><Siren size={16} /> Report Emergency</Link>
          </div>
        </header>

        {/* ── Command Center ──────────────────────────────────────────── */}
        <div style={{ flex: 1, minHeight: 0 }}>
          <CommandCenter onLogout={handleLogout} />
        </div>
      </main>
    </div>
  );
}
