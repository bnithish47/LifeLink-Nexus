import { motion } from 'framer-motion';
import { Siren, BrainCircuit, Truck, CheckCircle2, ArrowRight } from 'lucide-react';
import styles from './HowItWorks.module.css';

const steps = [
  {
    icon: Siren,
    title: 'Report',
    description: 'A citizen reports an emergency with location, type, and severity indicators.',
    color: '#ef4444',
  },
  {
    icon: BrainCircuit,
    title: 'Analyze & Triage',
    description: 'The system automatically scores severity and assigns an ESI priority level.',
    color: '#8b5cf6',
  },
  {
    icon: Truck,
    title: 'Dispatch',
    description: 'Optimal resources are identified and dispatched — ambulances, fire, police.',
    color: '#3b82f6',
  },
  {
    icon: CheckCircle2,
    title: 'Resolve',
    description: 'Responders arrive, handle the scene, and mark the incident as resolved.',
    color: '#22c55e',
  },
];

function HowItWorks() {
  return (
    <section className={styles.howItWorks} id="how-it-works">
      <div className={styles.header}>
        <motion.p
          className={styles.eyebrow}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
        >
          How It Works
        </motion.p>
        <motion.h2
          className={styles.title}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          From Emergency to Resolution in Four Steps
        </motion.h2>
      </div>

      <div className={styles.steps}>
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <motion.div
              key={step.title}
              className={styles.step}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-30px' }}
              transition={{ duration: 0.45, delay: i * 0.12 }}
            >
              <div className={styles.stepNumber}>{String(i + 1).padStart(2, '0')}</div>
              <div className={styles.iconCircle} style={{ background: `${step.color}18`, borderColor: `${step.color}40`, color: step.color }}>
                <Icon size={26} />
              </div>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepDesc}>{step.description}</p>
              {i < steps.length - 1 && (
                <div className={styles.arrow}>
                  <ArrowRight size={20} />
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

export default HowItWorks;