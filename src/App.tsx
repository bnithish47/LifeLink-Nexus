import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';

// Lazy-loaded route components for code splitting
const LandingPage = lazy(() => import('./features/landing/LandingPage'));
const LoginPage = lazy(() => import('./features/auth/LoginPage').then(m => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./features/auth/RegisterPage').then(m => ({ default: m.RegisterPage })));
const ProtectedRoute = lazy(() => import('./features/auth/ProtectedRoute').then(m => ({ default: m.ProtectedRoute })));
const DashboardPage = lazy(() => import('./features/operations/OperationsDashboard').then(m => ({ default: m.DashboardPage })));
const OverviewDashboard = lazy(() => import('./features/dashboard/DashboardPage').then(m => ({ default: m.DashboardPage })));
const EmergencyReportPage = lazy(() => import('./features/emergency/EmergencyReportPage').then(m => ({ default: m.EmergencyReportPage })));
const ResourceManagementPage = lazy(() => import('./features/resources/ResourceManagementPage').then(m => ({ default: m.ResourceManagementPage })));
const AnalyticsDashboard = lazy(() => import('./features/analytics/AnalyticsDashboard').then(m => ({ default: m.AnalyticsDashboard })));
const IncidentSimulator = lazy(() => import('./features/simulator/IncidentSimulator').then(m => ({ default: m.IncidentSimulator })));

// Loading fallback for lazy routes
function RouteLoader() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        height: '100vh',
        background: '#09090b',
        color: '#64748b',
        fontFamily: 'system-ui, sans-serif',
        gap: '1rem',
      }}
    >
      <div
        style={{
          width: 36,
          height: 36,
          border: '3px solid rgba(59,130,246,0.2)',
          borderTopColor: '#3b82f6',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <span style={{ fontSize: '0.9rem' }}>Loading…</span>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

function App() {
  const checkAuth = useAuthStore((state) => state.checkAuth);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/overview" element={<ProtectedRoute><OverviewDashboard /></ProtectedRoute>} />
        <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="/report-emergency" element={<EmergencyReportPage />} />
        <Route path="/resources" element={<ProtectedRoute><ResourceManagementPage /></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute><AnalyticsDashboard /></ProtectedRoute>} />
        <Route path="/simulator" element={<ProtectedRoute><IncidentSimulator /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
