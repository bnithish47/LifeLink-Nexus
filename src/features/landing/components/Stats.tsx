import { motion } from 'framer-motion';
import { Zap, Radio, Layers, BrainCircuit } from 'lucide-react';
import styles from './Stats.module.css';

const stats = [
  {
    value: '60%',
    label: 'Faster Emergency Coordination',
    description: 'From incident report to triage in under 10 seconds.',
    icon: Zap,
    color: '#3b82f6',
  },
  {
    value: '24/7',
    label: 'Real-Time Incident Tracking',
    description: 'Monitor every active incident across all response zones.',
    icon: Radio,
    color: '#22c55e',
  },
  {
    value: '3+',
    label: 'Multi-Resource Dispatch',
    description: 'Coordinate ambulances, fire units, and police simultaneously.',
    icon: Layers,
    color: '#f59e0b',
  },
  {
    value: 'AI',
    label: 'Intelligent Triage',
    description: 'Automated ESI-level severity scoring for every report.',
    icon: BrainCircuit,
    color: '#8b5cf6',
  },
];

function Stats() {
  return (
    <section className={styles.stats} id="stats">
      <div className={styles.grid}>
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              className={styles.card}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.45, delay: i * 0.1 }}
            >
              <div className={styles.iconBox} style={{ background: `${stat.color}18`, color: stat.color }}>
                <Icon size={22} />
              </div>
              <div className={styles.value} style={{ color: stat.color }}>{stat.value}</div>
              <div className={styles.label}>{stat.label}</div>
              <div className={styles.desc}>{stat.description}</div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

export default Stats;