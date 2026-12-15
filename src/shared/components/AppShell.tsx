import type { ReactNode } from 'react';
import { AppSidebar } from './AppSidebar';
import styles from './AppShell.module.css';

interface AppShellProps {
  children: ReactNode;
  activeRoute?: string;
}

export function AppShell({ children, activeRoute }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <AppSidebar activeRoute={activeRoute} />
      <main className={styles.main}>
        {children}
      </main>
    </div>
  );
}
