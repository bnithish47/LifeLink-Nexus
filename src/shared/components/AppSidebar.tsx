import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  LayoutGrid,
  Zap,
  Users,
  BarChart3,
  LogOut,
  Menu,
  X,
  Beaker,
  Home,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import styles from './AppSidebar.module.css';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  variant?: 'default' | 'emergency';
}

// Navigation items shown to authenticated users
const AUTHENTICATED_NAV_ITEMS: NavItem[] = [
  { to: '/overview', label: 'Overview', icon: Home },
  { to: '/dashboard', label: 'Command Center', icon: ShieldCheck },
  { to: '/report-emergency', label: 'Report Emergency', icon: Zap, variant: 'emergency' },
  { to: '/resources', label: 'Resources', icon: Users },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/simulator', label: 'Simulator', icon: Beaker },
];

// Navigation items shown to unauthenticated/public users
const PUBLIC_NAV_ITEMS: NavItem[] = [
  { to: '/report-emergency', label: 'Report Emergency', icon: Zap, variant: 'emergency' },
];

interface AppSidebarProps {
  activeRoute?: string;
}

export function AppSidebar({ activeRoute = '/dashboard' }: AppSidebarProps) {
  const navigate = useNavigate();
  const { logout, isAuthenticated } = useAuthStore();
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
    setIsMobileOpen(false);
  };

  const handleNavClick = () => {
    setIsMobileOpen(false);
  };

  const sidebarContent = (
    <>
      {/* Brand */}
      <div className={styles.brand}>
        <ShieldCheck size={20} />
        <span>LifeLink <em>Nexus</em></span>
      </div>

      {/* Navigation */}
      <div className={styles.navSection}>
        <span className={styles.navSectionLabel}>Navigation</span>
      </div>
      <nav className={styles.navList}>
        {(isAuthenticated ? AUTHENTICATED_NAV_ITEMS : PUBLIC_NAV_ITEMS).map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`${styles.navLink} ${
                item.variant === 'emergency' ? styles.navEmergency : ''
              } ${isActive ? styles.navActive : ''}`}
              onClick={handleNavClick}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className={styles.sidebarFooter}>
        {isAuthenticated && (
          <button onClick={handleLogout} className={styles.signOutBtn}>
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        )}
        <Link to="/" className={styles.linkBtn} onClick={handleNavClick}>
          Back to landing
        </Link>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile Toggle */}
      <button
        className={styles.mobileToggle}
        onClick={() => setIsMobileOpen(!isMobileOpen)}
        aria-label={isMobileOpen ? 'Close menu' : 'Open menu'}
      >
        {isMobileOpen ? <X size={20} /> : <Menu size={20} />}
      </button>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className={styles.mobileOverlay}
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Desktop Sidebar */}
      <aside className={styles.sidebar}>
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar */}
      <aside
        className={`${styles.sidebarMobile} ${isMobileOpen ? styles.sidebarMobileOpen : ''}`}
      >
        {sidebarContent}
      </aside>
    </>
  );
}
