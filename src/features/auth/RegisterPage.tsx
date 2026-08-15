import { Link } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import styles from './AuthLayout.module.css';

export function RegisterPage() {
  return (
    <AuthLayout title="Create your account" subtitle="Join the network to coordinate emergency response operations.">
      <form className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="name">Name</label>
          <input id="name" type="text" placeholder="Amara Okafor" />
        </div>
        <div className={styles.field}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" placeholder="ops@lifelink.example" />
        </div>
        <div className={styles.field}>
          <label htmlFor="phone">Phone</label>
          <input id="phone" type="tel" placeholder="+1 555 0123" />
        </div>
        <div className={styles.field}>
          <label htmlFor="organization">Organization</label>
          <input id="organization" type="text" placeholder="Metro Emergency Coordination" />
        </div>
        <div className={styles.field}>
          <label htmlFor="password">Password</label>
          <input id="password" type="password" placeholder="••••••••" />
        </div>
        <div className={styles.field}>
          <label htmlFor="confirmPassword">Confirm Password</label>
          <input id="confirmPassword" type="password" placeholder="••••••••" />
        </div>
        <button type="submit" className={styles.submitButton}>Register</button>
      </form>
      <p className={styles.footerText}>
        Already registered? <Link to="/login" className={styles.linkButton}>Login instead</Link>
      </p>
    </AuthLayout>
  );
}
