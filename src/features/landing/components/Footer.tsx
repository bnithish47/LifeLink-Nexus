import { Link } from 'react-router-dom';
import { ShieldCheck, Siren } from 'lucide-react';
import styles from './Footer.module.css';

function Footer() {
  return (
    <>
      {/* Emergency CTA Banner */}
      <section className={styles.cta}>
        <div className={styles.ctaInner}>
          <div className={styles.ctaContent}>
            <h2 className={styles.ctaTitle}>Every second matters in an emergency</h2>
            <p className={styles.ctaDesc}>
              LifeLink Nexus connects citizens directly to emergency services with
              AI-powered triage and real-time resource coordination across Mysuru.
            </p>
          </div>
          <Link to="/report-emergency" className={styles.ctaBtn}>
            <Siren size={18} />
            Report Emergency Now
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerTop}>
            <div className={styles.footerBrand}>
              <div className={styles.brandLogo}>
                <ShieldCheck size={22} />
                LifeLink <em>Nexus</em>
              </div>
              <p className={styles.brandDesc}>
                AI-powered emergency coordination platform. Triage incidents,
                dispatch resources, and connect citizens to hospitals — all in
                real time across Mysuru, Karnataka.
              </p>
            </div>

            <div className={styles.footerLinks}>
              <div className={styles.linkGroup}>
                <h4>Platform</h4>
                <Link to="/report-emergency">Report Emergency</Link>
                <Link to="/login">Dispatcher Login</Link>
                <Link to="/register">Create Account</Link>
                <a href="#features">Features</a>
              </div>
              <div className={styles.linkGroup}>
                <h4>Resources</h4>
                <a href="#how-it-works">How It Works</a>
                <a href="#stats">Capabilities</a>
                <a href="#features">AI Triage</a>
                <a href="#features">Dispatch</a>
              </div>
              <div className={styles.linkGroup}>
                <h4>Emergency</h4>
                <a href="tel:112">National Emergency: 112</a>
                <a href="tel:108">Ambulance: 108</a>
                <a href="tel:101">Fire: 101</a>
                <a href="tel:100">Police: 100</a>
              </div>
            </div>
          </div>

          <div className={styles.footerBottom}>
            <p className={styles.copyright}>
              © {new Date().getFullYear()} LifeLink Nexus. Emergency Response Coordination Platform.
            </p>
            <p className={styles.tech}>
              Built with React · Prisma · SQLite · Leaflet · OSRM
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}

export default Footer;