import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import styles from './AuthLayout.module.css';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className={styles.panel}
        >
          <Link to="/" className={styles.brand}>
            <ShieldCheck size={20} />
            LifeLink Nexus
          </Link>
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {children}
        </motion.div>
      </div>
    </div>
  );
}
