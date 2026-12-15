import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Siren,
  Activity,
  MapPin,
  Users,
  Clock,
  Zap,
  ChevronRight,
} from 'lucide-react';
import styles from './Hero.module.css';

function Hero() {
  return (
    <section className={styles.hero}>
      <div className={styles.container}>
        {/* Left content */}
        <motion.div
          className={styles.content}
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          <div className={styles.badge}>
            <Zap size={14} />
            <span>Intelligent Emergency Response</span>
          </div>

          <h1 className={styles.headline}>
            Every Second Counts.
            <br />
            <span className={styles.accent}>LifeLink Nexus</span> Saves Them.
          </h1>

          <p className={styles.description}>
            An AI-powered emergency coordination platform that triages incidents,
            dispatches the right resources, and connects citizens to hospitals —
            all in real time.
          </p>

          <div className={styles.actions}>
            <Link to="/report-emergency" className={styles.primaryBtn}>
              <Siren size={18} />
              Report Emergency
            </Link>
            <a href="#how-it-works" className={styles.secondaryBtn}>
              See How It Works
              <ChevronRight size={16} />
            </a>
          </div>
        </motion.div>

        {/* Right visual — mock command center */}
        <motion.div
          className={styles.visual}
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: 0.2, ease: 'easeOut' }}
        >
          <div className={styles.dashboard}>
            {/* Header bar */}
            <div className={styles.dashHeader}>
              <div className={styles.dashTitle}>
                <Activity size={14} />
                <span>Command Center</span>
              </div>
              <div className={styles.liveBadge}>
                <span className={styles.liveDot} />
                Live
              </div>
            </div>

            {/* Metric row */}
            <div className={styles.metricRow}>
              <div className={styles.metricCard}>
                <div className={styles.metricIcon} style={{ background: 'rgba(34,197,94,0.15)', color: '#4ade80' }}>
                  <Users size={16} />
                </div>
                <div>
                  <div className={styles.metricValue}>84</div>
                  <div className={styles.metricLabel}>Active Units</div>
                </div>
              </div>
              <div className={styles.metricCard}>
                <div className={styles.metricIcon} style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
                  <Siren size={16} />
                </div>
                <div>
                  <div className={styles.metricValue}>12</div>
                  <div className={styles.metricLabel}>Open Incidents</div>
                </div>
              </div>
            </div>

            {/* Incident list mockup */}
            <div className={styles.incidentList}>
              <div className={styles.incidentItem}>
                <div className={styles.incidentDot} style={{ background: '#ef4444' }} />
                <div className={styles.incidentInfo}>
                  <span className={styles.incidentId}>INC-104</span>
                  <span className={styles.incidentLoc}>Central Station</span>
                </div>
                <span className={styles.severityTag} style={{ background: 'rgba(239,68,68,0.15)', color: '#fca5a5' }}>Critical</span>
              </div>
              <div className={styles.incidentItem}>
                <div className={styles.incidentDot} style={{ background: '#f59e0b' }} />
                <div className={styles.incidentInfo}>
                  <span className={styles.incidentId}>INC-102</span>
                  <span className={styles.incidentLoc}>Harbor District</span>
                </div>
                <span className={styles.severityTag} style={{ background: 'rgba(245,158,11,0.15)', color: '#fbbf24' }}>High</span>
              </div>
              <div className={styles.incidentItem}>
                <div className={styles.incidentDot} style={{ background: '#3b82f6' }} />
                <div className={styles.incidentInfo}>
                  <span className={styles.incidentId}>INC-103</span>
                  <span className={styles.incidentLoc}>Riverside</span>
                </div>
                <span className={styles.severityTag} style={{ background: 'rgba(59,130,246,0.15)', color: '#93c5fd' }}>Medium</span>
              </div>
            </div>

            {/* Response time indicator */}
            <div className={styles.responseBar}>
              <div className={styles.responseLabel}>
                <Clock size={12} />
                <span>Avg Response Time</span>
              </div>
              <div className={styles.responseTrack}>
                <motion.div
                  className={styles.responseFill}
                  initial={{ width: 0 }}
                  animate={{ width: '72%' }}
                  transition={{ duration: 1.2, delay: 0.8, ease: 'easeOut' }}
                />
              </div>
              <span className={styles.responseTime}>4.2 min</span>
            </div>

            {/* Map indicator */}
            <div className={styles.mapBar}>
              <MapPin size={14} />
              <span>14 active response zones monitored</span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export default Hero;