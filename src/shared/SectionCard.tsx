import type { ReactNode } from 'react';

interface SectionCardProps {
  title: string;
  children: ReactNode;
  accent?: string;
}

export function SectionCard({ title, children, accent = 'linear-gradient(135deg, rgba(59,130,246,0.25), rgba(15,23,42,0))' }: SectionCardProps) {
  return (
    <section className="panel" style={{ background: accent }}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}
