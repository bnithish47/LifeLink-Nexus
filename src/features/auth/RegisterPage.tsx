import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { AuthLayout } from './AuthLayout';
import styles from './AuthLayout.module.css';

export function RegisterPage() {
  const navigate = useNavigate();
  const { register, isLoading, error, clearError } = useAuthStore();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [role, setRole] = useState<'CITIZEN' | 'DISPATCHER' | 'RESPONDER' | 'HOSPITAL_ADMIN'>('CITIZEN');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearError();
    setValidationError(null);

    if (!name.trim() || !email.trim() || !password.trim()) {
      setValidationError('Please fill in all required fields.');
      return;
    }

    if (password !== confirmPassword) {
      setValidationError('Passwords do not match.');
      return;
    }

    if (password.length < 8) {
      setValidationError('Password must be at least 8 characters long.');
      return;
    }

    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        organization: organization.trim() || undefined,
        role,
        password,
      });
      navigate('/dashboard');
    } catch {
      // Error handled by store
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Join the network to coordinate emergency response operations.">
      <form className={styles.form} onSubmit={handleSubmit}>
        {(error || validationError) && (
          <div style={{
            padding: '0.75rem 1rem',
            borderRadius: '0.8rem',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#fca5a5',
            fontSize: '0.9rem',
          }}>
            {validationError || error}
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="name">Full Name *</label>
          <input
            id="name"
            type="text"
            placeholder="Amara Okafor"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isLoading}
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="email">Email Address *</label>
          <input
            id="email"
            type="email"
            placeholder="ops@lifelink.example"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isLoading}
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="role">Platform Role *</label>
          <select
            id="role"
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
            disabled={isLoading}
            style={{
              width: '100%',
              padding: '0.8rem 0.95rem',
              borderRadius: '0.9rem',
              border: '1px solid rgba(148, 163, 184, 0.24)',
              background: 'rgba(2, 6, 23, 0.65)',
              color: 'white',
            }}
          >
            <option value="CITIZEN">Citizen / Public Reporter</option>
            <option value="DISPATCHER">Emergency Dispatcher</option>
            <option value="RESPONDER">First Responder / Ambulance Crew</option>
            <option value="HOSPITAL_ADMIN">Hospital Triage Admin</option>
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="phone">Phone Number</label>
          <input
            id="phone"
            type="tel"
            placeholder="+1 555 0123"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={isLoading}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="organization">Organization</label>
          <input
            id="organization"
            type="text"
            placeholder="Metro Emergency Coordination"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            disabled={isLoading}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="password">Password *</label>
          <input
            id="password"
            type="password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isLoading}
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="confirmPassword">Confirm Password *</label>
          <input
            id="confirmPassword"
            type="password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={isLoading}
            required
          />
        </div>

        <button type="submit" className={styles.submitButton} disabled={isLoading}>
          {isLoading ? 'Creating Account...' : 'Register'}
        </button>
      </form>

      <p className={styles.footerText}>
        Already registered? <Link to="/login" className={styles.linkButton}>Login instead</Link>
      </p>
    </AuthLayout>
  );
}
