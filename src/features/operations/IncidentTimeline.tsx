import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Siren,
  Radio,
  Truck,
  CheckCircle2,
  Clock,
  CircleDot,
  AlertTriangle,
  Loader2,
  Shield,
  HeartPulse,
} from 'lucide-react';
import { getIncidentTimeline, type TimelineEvent } from '../../api/auditApi';
import styles from './IncidentTimeline.module.css';

// ── Status / Action Config ────────────────────────────────────────────────

const EVENT_CONFIG: Record<string, { color: string; bgColor: string; icon: typeof Siren }> = {
  INCIDENT_CREATED:       { color: '#3b82f6', bgColor: 'rgba(59,130,246,0.12)',  icon: Siren },
  INCIDENT_STATUS_CHANGED:{ color: '#f59e0b', bgColor: 'rgba(245,158,11,0.12)', icon: Radio },
  RESOURCE_DISPATCHED:    { color: '#a855f7', bgColor: 'rgba(168,85,247,0.12)', icon: Truck },
  DISPATCH_EVENT:         { color: '#a855f7', bgColor: 'rgba(168,85,247,0.12)', icon: Truck },
  RESOURCE_ARRIVED:       { color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',  icon: HeartPulse },
  DISPATCH_COMPLETED:     { color: '#22c55e', bgColor: 'rgba(34,197,94,0.12)',  icon: CheckCircle2 },
  RESOURCE_STATUS_UPDATE: { color: '#06b6d4', bgColor: 'rgba(6,182,212,0.12)',  icon: CircleDot },
  RESOURCE_LIFECYCLE_ADVANCED: { color: '#8b5cf6', bgColor: 'rgba(139,92,246,0.12)', icon: Truck },
  RESOURCE_LIFECYCLE:     { color: '#8b5cf6', bgColor: 'rgba(139,92,246,0.12)', icon: Truck },
};

const DEFAULT_CONFIG = { color: '#64748b', bgColor: 'rgba(100,116,139,0.12)', icon: AlertTriangle };

const STATUS_COLORS: Record<string, string> = {
  REPORTED: '#3b82f6',
  TRIAGED: '#f59e0b',
  DISPATCHED: '#a855f7',
  EN_ROUTE: '#06b6d4',
  ARRIVED: '#22c55e',
  RESOLVED: '#22c55e',
  CANCELLED: '#ef4444',
};

// ── Props ─────────────────────────────────────────────────────────────────

interface IncidentTimelineProps {
  incidentId: string;
  currentStatus: string;
  refreshKey?: number;
}

// ── Component ─────────────────────────────────────────────────────────────

export function IncidentTimeline({ incidentId, currentStatus, refreshKey }: IncidentTimelineProps) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchTimeline = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await getIncidentTimeline(incidentId);
        if (!cancelled) {
          setEvents(result.timeline);
        }
      } catch {
        if (!cancelled) {
          setError('Failed to load timeline.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };
    fetchTimeline();
    return () => { cancelled = true; };
  }, [incidentId, refreshKey]);

  if (isLoading) {
    return (
      <div className={styles.loadingState}>
        <Loader2 size={18} className={styles.spinner} />
        <span>Loading timeline…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.errorState}>
        <AlertTriangle size={16} />
        <span>{error}</span>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className={styles.emptyState}>
        <Clock size={18} />
        <span>No timeline events recorded yet.</span>
      </div>
    );
  }

  // Identify the latest event index for highlighting
  const latestIndex = events.length - 1;

  return (
    <div className={styles.timelineWrapper}>
      {/* Current status badge */}
      <div className={styles.currentStatusBadge}>
        <span className={styles.currentStatusLabel}>Current Status</span>
        <span
          className={styles.currentStatusValue}
          style={{ color: STATUS_COLORS[currentStatus] || '#64748b' }}
        >
          {currentStatus.replace('_', ' ')}
        </span>
      </div>

      <div className={styles.timeline}>
      {events.map((event, index) => {
        const config = EVENT_CONFIG[event.type] || DEFAULT_CONFIG;
        const Icon = config.icon;
        const isLatest = index === latestIndex;
        const isResolved = event.type === 'DISPATCH_COMPLETED' || event.action?.includes('RESOLVED');
        const isCancelled = event.description?.includes('CANCELLED');

        return (
          <motion.div
            key={event.id}
            className={`${styles.timelineItem} ${isLatest ? styles.timelineItemLatest : ''}`}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: index * 0.05 }}
          >
            {/* Connector line */}
            {index < events.length - 1 && (
              <div
                className={styles.connectorLine}
                style={{ background: isResolved || isCancelled ? '#334155' : config.color }}
              />
            )}

            {/* Node */}
            <div
              className={`${styles.node} ${isLatest ? styles.nodeLatest : ''}`}
              style={{
                background: config.bgColor,
                borderColor: config.color,
                color: config.color,
              }}
            >
              <Icon size={14} />
            </div>

            {/* Content */}
            <div className={styles.content}>
              <div className={styles.contentHeader}>
                <span className={styles.eventAction} style={{ color: config.color }}>
                  {event.action}
                </span>
                <span className={styles.eventTime}>
                  {formatTime(event.timestamp)}
                </span>
              </div>

              {event.description && (
                <p className={styles.eventDescription}>{event.description}</p>
              )}

              <div className={styles.eventMeta}>
                {event.actor && (
                  <span className={styles.actor}>
                    <Shield size={10} />
                    {event.actor}
                    {event.actorRole && <span className={styles.actorRole}>{event.actorRole}</span>}
                  </span>
                )}
                {isLatest && (
                  <span className={styles.latestBadge}>Current</span>
                )}
              </div>
            </div>
          </motion.div>
        );
      })}
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  if (isToday) {
    return timeStr;
  }

  const dateStr = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  return `${dateStr}, ${timeStr}`;
}
