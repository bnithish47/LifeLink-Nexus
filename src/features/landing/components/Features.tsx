import { motion } from 'framer-motion';
import {
  BrainCircuit,
  Truck,
  Hospital,
  Radio,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import styles from './Features.module.css';

const features = [
  {
    icon: BrainCircuit,
    title: 'Intelligent Incident Triage',
    description:
      'Automated ESI-level scoring analyzes casualty count, trauma indicators, and hazard flags to prioritize the most critical emergencies.',
    color: '#8b5cf6',
  },
  {
    icon: Truck,
    title: 'Emergency Resource Dispatch',
    description:
      'Automatically assigns ambulances, fire units, hazmat teams, and police based on incident type and severity.',
    color: '#3b82f6',
  },
  {
    icon: Hospital,
    title: 'Hospital Coordination',
    description:
      'Real-time bed availability tracking and direct hospital notification for incoming critical patients.',
    color: '#22c55e',
  },
  {
    icon: Radio,
    title: 'Real-Time Incident Tracking',
    description:
      'Monitor every incident from report to resolution with live status updates and timeline history.',
    color: '#f59e0b',
  },
  {
    icon: MapPin,
    title: 'Location-Based Response',
    description:
      'GPS-enabled incident reporting with automatic nearest-unit dispatch and optimized routing.',
    color: '#ef4444',
  },
  {
    icon: ShieldCheck,
    title: 'Emergency Status Management',
    description:
      'Full lifecycle tracking from REPORTED → TRIAGED → DISPATCHED → EN_ROUTE → ARRIVED → RESOLVED.',
    color: '#06b6d4',
  },
];

function Features() {
  return (
    <section className={styles.features} id="features">
      <div className={styles.header}>
        <motion.p
          className={styles.eyebrow}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
        >
          Platform Capabilities
        </motion.p>
        <motion.h2
          className={styles.title}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          Built for Emergency Response Teams
        </motion.h2>
        <motion.p
          className={styles.subtitle}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.2 }}
        >
          Every feature is designed to reduce response time and save lives.
        </motion.p>
      </div>

      <div className={styles.grid}>
        {features.map((feature, i) => {
          const Icon = feature.icon;
          return (
            <motion.div
              key={feature.title}
              className={styles.card}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-30px' }}
              transition={{ duration: 0.45, delay: i * 0.08 }}
            >
              <div className={styles.iconBox} style={{ background: `${feature.color}15`, color: feature.color }}>
                <Icon size={22} />
              </div>
              <h3 className={styles.cardTitle}>{feature.title}</h3>
              <p className={styles.cardDesc}>{feature.description}</p>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

export default Features;