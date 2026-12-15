import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';

/**
 * Wraps any route that requires an authenticated user.
 * - Shows a minimal loading state while `checkAuth` runs on first load.
 * - Redirects to /login (preserving the intended destination) when unauthenticated.
 * - Renders children normally when authenticated.
 */
export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  const location = useLocation();

  // While the initial checkAuth() is in flight, show a non-flashy loader
  // so the user never sees the protected page before we know their auth state.
  if (isLoading) {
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
        <span style={{ fontSize: '0.9rem' }}>Verifying access…</span>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Pass the current location so Login can redirect back after success
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
