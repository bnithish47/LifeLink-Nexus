import { Link } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import styles from './AuthLayout.module.css';

export function LoginPage() {
  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to manage your incident response workspace.">
      <form className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" placeholder="ops@lifelink.example" />
        </div>
        <div className={styles.field}>
          <label htmlFor="password">Password</label>
          <input id="password" type="password" placeholder="••••••••" />
        </div>
        <div className={styles.row}>
          <label>
            <input type="checkbox" /> Remember me
          </label>
          <button type="button" className={styles.linkButton}>Forgot password?</button>
        </div>
        <button type="submit" className={styles.submitButton}>Login</button>
      </form>
      <p className={styles.footerText}>
        New here? <Link to="/register" className={styles.linkButton}>Create an account</Link>
      </p>
    </AuthLayout>
  );
}
