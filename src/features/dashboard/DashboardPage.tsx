import { motion } from 'framer-motion';
import { BellRing, ClipboardList, LayoutGrid, LifeBuoy, MapPinned, ShieldCheck, Users, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import styles from './DashboardPage.module.css';

const stats = [
  { label: 'Active Units', value: '84', icon: Users },
  { label: 'Open Incidents', value: '12', icon: ClipboardList },
  { label: 'Available Beds', value: '27', icon: ShieldCheck },
  { label: 'Response Score', value: '94%', icon: Zap },
  { label: 'Coverage Zone', value: 'North', icon: MapPinned },
  { label: 'Support Requests', value: '18', icon: LifeBuoy },
];

const incidents = [
  { id: 'INC-102', location: 'Harbor District', severity: 'High', status: 'Escalated' },
  { id: 'INC-103', location: 'Riverside', severity: 'Medium', status: 'Monitoring' },
  { id: 'INC-104', location: 'Central Station', severity: 'Critical', status: 'Dispatched' },
];

const alerts = [
  'Multiple trauma cases reported near the east corridor.',
  'Police unit requested ambulance support for transport.',
  'Hospital bed capacity is now low in sector C.',
];

export function DashboardPage() {
  return (
    <div className={styles.page}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <ShieldCheck size={20} />
          <span>LifeLink Nexus</span>
        </div>
        <nav className={styles.navList}>
          <a className={styles.active} href="#"><LayoutGrid size={18} /> Overview</a>
          <a href="#"><ClipboardList size={18} /> Incidents</a>
          <a href="#"><Users size={18} /> Teams</a>
          <a href="#"><BellRing size={18} /> Alerts</a>
        </nav>
        <div className={styles.sidebarFooter}>
          <Link to="/" className={styles.linkButton}>Back to landing</Link>
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Operations Center</p>
            <h1>Good morning, Dr. Chen</h1>
          </div>
          <button className={styles.headerButton}>+ New Scenario</button>
        </header>

        <section className={styles.welcomeCard}>
          <div>
            <h2>Incident readiness is strong across the network.</h2>
            <p>Four priority transports are currently queued with a balanced distribution of ambulances and hospital capacity.</p>
          </div>
          <div className={styles.statusBadge}>Stable</div>
        </section>

        <section className={styles.statsGrid}>
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <motion.article key={stat.label} className={styles.statCard} whileHover={{ y: -4 }}>
                <div className={styles.statIcon}><Icon size={18} /></div>
                <div>
                  <strong>{stat.value}</strong>
                  <span>{stat.label}</span>
                </div>
              </motion.article>
            );
          })}
        </section>

        <section className={styles.contentGrid}>
          <article className={styles.panel}>
            <div className={styles.panelHeader}>
              <h3>Quick Actions</h3>
              <button className={styles.panelButton}>Run Drill</button>
            </div>
            <div className={styles.actionsList}>
              <button>Dispatch Ambulance</button>
              <button>Alert Hospital</button>
              <button>Open Coordination Room</button>
            </div>
          </article>

          <article className={styles.panel}>
            <div className={styles.panelHeader}>
              <h3>Emergency Alerts</h3>
              <span className={styles.alertPill}>Live</span>
            </div>
            <ul className={styles.alertList}>
              {alerts.map((alert) => (
                <li key={alert}>{alert}</li>
              ))}
            </ul>
          </article>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3>Recent Incidents</h3>
            <a href="#">View all</a>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Incident ID</th>
                <th>Location</th>
                <th>Severity</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((incident) => (
                <tr key={incident.id}>
                  <td>{incident.id}</td>
                  <td>{incident.location}</td>
                  <td>{incident.severity}</td>
                  <td>{incident.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}
