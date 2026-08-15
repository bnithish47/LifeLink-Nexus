import { Link } from "react-router-dom";
import styles from "./Navbar.module.css";

function Navbar() {
  return (
    <nav className={styles.navbar}>
      <div className={styles.logo}>
        🚑 LifeLink <span>Nexus</span>
      </div>

      <ul className={styles.navLinks}>
        <li><a href="#features">Features</a></li>
        <li><a href="#how-it-works">How It Works</a></li>
        <li><a href="#stats">Resources</a></li>
        <li><a href="#contact">Contact</a></li>
      </ul>

      <div className={styles.actions}>
        <Link to="/login" className={styles.loginBtn}>
          Login
        </Link>

        <Link to="/register" className={styles.registerBtn}>
          Register
        </Link>
      </div>
    </nav>
  );
}

export default Navbar;