import styles from "./LandingPage.module.css";

import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import Stats from "./components/Stats";
import Features from "./components/Features";
import HowItWorks from "./components/HowItWorks";
import Footer from "./components/Footer";

function LandingPage() {
  return (
    <div className={styles.page}>
      <Navbar />

      <main>
        <Hero />
        <Stats />
        <Features />
        <HowItWorks />
      </main>

      <Footer />
    </div>
  );
}

export default LandingPage;