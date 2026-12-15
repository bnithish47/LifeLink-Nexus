import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  BellRing,
  CheckCheck,
  X,
  Siren,
  BrainCircuit,
  Truck,
  Radio,
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  Info,
  Clock,
} from 'lucide-react';
import {
  listNotifications,
  getUnreadCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  type Notification,
} from '../../api/notificationApi';
import styles from './NotificationCenter.module.css';

// ── Helpers ───────────────────────────────────────────────────────────

const TYPE_ICONS: Record<string, typeof Bell> = {
  CRITICAL_INCIDENT: Siren,
  TRIAGE_RECOMMENDED: BrainCircuit,
  TRIAGE_ACCEPTED: CheckCircle2,
  TRIAGE_OVERRIDDEN: ShieldAlert,
  RESOURCE_DISPATCHED: Truck,
  STATUS_CHANGED: Radio,
  INCIDENT_ESCALATED: AlertTriangle,
  INCIDENT_RESOLVED: CheckCircle2,
  SYSTEM: Info,
};

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f59e0b',
  MEDIUM: '#3b82f6',
  INFO: '#64748b',
};

const TYPE_LABELS: Record<string, string> = {
  CRITICAL_INCIDENT: 'Critical Incident',
  TRIAGE_RECOMMENDED: 'AI Triage',
  TRIAGE_ACCEPTED: 'Triage Accepted',
  TRIAGE_OVERRIDDEN: 'Triage Overridden',
  RESOURCE_DISPATCHED: 'Resource Dispatched',
  STATUS_CHANGED: 'Status Changed',
  INCIDENT_ESCALATED: 'Incident Escalated',
  INCIDENT_RESOLVED: 'Incident Resolved',
  SYSTEM: 'System',
};

function formatRelativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffSeconds = Math.floor((now - then) / 1000);

  if (diffSeconds < 60) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  if (diffSeconds < 604800) return `${Math.floor(diffSeconds / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ── Component ─────────────────────────────────────────────────────────

export function NotificationCenter() {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showSuccess, setShowSuccess] = useState<string | null>(null);

  // ── Fetch Data ───────────────────────────────────────────────────

  const fetchUnreadCount = useCallback(async () => {
    try {
      const count = await getUnreadCount();
      setUnreadCount(count);
    } catch {
      // Silently fail — don't break the UI
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const filters = filter === 'unread' ? { isRead: false } : {};
      const data = await listNotifications(filters);
      setNotifications(data.notifications);
    } catch {
      // Silently fail
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  // Poll for unread count every 15s
  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 15000);
    return () => clearInterval(interval);
  }, [fetchUnreadCount]);

  // Fetch notifications when panel opens
  useEffect(() => {
    if (isOpen) {
      fetchNotifications();
    }
  }, [isOpen, fetchNotifications]);

  // ── Close on outside click ───────────────────────────────────────

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  // ── Handlers ─────────────────────────────────────────────────────

  const handleMarkAsRead = async (notification: Notification) => {
    if (notification.isRead) return;
    try {
      await markNotificationAsRead(notification.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Silently fail
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const count = await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      setShowSuccess(`Marked ${count} notification(s) as read`);
      setTimeout(() => setShowSuccess(null), 3000);
    } catch {
      // Silently fail
    }
  };

  const handleOpenIncident = (notification: Notification) => {
    handleMarkAsRead(notification);
    setIsOpen(false);
    // Navigate to dashboard; the notification gives context about the incident
    if (notification.incidentId) {
      navigate('/dashboard');
    }
  };

  // ── Render ───────────────────────────────────────────────────────

  return (
    <div className={styles.container} ref={panelRef}>
      {/* Bell button */}
      <button
        className={styles.bellBtn}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Notifications"
      >
        {unreadCount > 0 ? <BellRing size={20} /> : <Bell size={20} />}
        {unreadCount > 0 && (
          <motion.span
            className={styles.badge}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            key={unreadCount}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </motion.span>
        )}
      </button>

      {/* Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className={styles.panel}
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.2 }}
          >
            {/* Panel Header */}
            <div className={styles.panelHeader}>
              <div className={styles.panelTitle}>
                <BellRing size={16} />
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className={styles.headerBadge}>{unreadCount} new</span>
                )}
              </div>
              <div className={styles.panelActions}>
                {unreadCount > 0 && (
                  <button className={styles.markAllBtn} onClick={handleMarkAllAsRead}>
                    <CheckCheck size={14} /> Mark All Read
                  </button>
                )}
                <button className={styles.closeBtn} onClick={() => setIsOpen(false)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Success toast */}
            <AnimatePresence>
              {showSuccess && (
                <motion.div
                  className={styles.successToast}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <CheckCircle2 size={14} /> {showSuccess}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Filter tabs */}
            <div className={styles.filterTabs}>
              <button
                className={`${styles.filterTab} ${filter === 'all' ? styles.filterTabActive : ''}`}
                onClick={() => setFilter('all')}
              >
                All
              </button>
              <button
                className={`${styles.filterTab} ${filter === 'unread' ? styles.filterTabActive : ''}`}
                onClick={() => setFilter('unread')}
              >
                Unread
                {unreadCount > 0 && <span className={styles.filterCount}>{unreadCount}</span>}
              </button>
            </div>

            {/* Notification list */}
            <div className={styles.notificationList}>
              {isLoading ? (
                <div className={styles.emptyState}>
                  <div className={styles.spinner} />
                  <span>Loading notifications...</span>
                </div>
              ) : notifications.length === 0 ? (
                <div className={styles.emptyState}>
                  <Bell size={32} style={{ opacity: 0.3 }} />
                  <span>{filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}</span>
                </div>
              ) : (
                notifications.map((notification) => {
                  const Icon = TYPE_ICONS[notification.type] || Info;
                  const color = SEVERITY_COLORS[notification.severity] || '#64748b';
                  return (
                    <motion.div
                      key={notification.id}
                      className={`${styles.notificationItem} ${!notification.isRead ? styles.unread : ''}`}
                      onClick={() => handleOpenIncident(notification)}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      whileHover={{ backgroundColor: 'rgba(255,255,255,0.04)' }}
                    >
                      {!notification.isRead && <div className={styles.unreadDot} />}
                      <div className={styles.notifIcon} style={{ background: `${color}18`, color }}>
                        <Icon size={16} />
                      </div>
                      <div className={styles.notifContent}>
                        <div className={styles.notifHeader}>
                          <span className={styles.notifTitle}>{notification.title}</span>
                          <span className={styles.notifTime}>
                            <Clock size={10} />
                            {formatRelativeTime(notification.createdAt)}
                          </span>
                        </div>
                        <p className={styles.notifMessage}>{notification.message}</p>
                        <div className={styles.notifMeta}>
                          <span
                            className={styles.notifTypeTag}
                            style={{ background: `${color}18`, color }}
                          >
                            {TYPE_LABELS[notification.type] || notification.type}
                          </span>
                          {notification.trackingNumber && (
                            <span className={styles.notifTracking}>{notification.trackingNumber}</span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
