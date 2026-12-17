"use client";

import Link from "next/link";
import Image from "next/image";
import { useId, useState, type CSSProperties } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDollarSign,
  CreditCard,
  Fingerprint,
  Menu,
  Shield,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import styles from "./orbit-cards-hero.module.css";

const orbitCards = [
  {
    title: "PAYMENTS",
    body: "A clearer way to keep track.",
    image: "/images/workspace.jpg",
    icon: CreditCard,
  },
  {
    title: "PAYROLL",
    body: "People, thoughtfully organized.",
    image: "/images/team.jpg",
    icon: Users,
  },
  {
    title: "WALLET",
    body: "Wallet tools are coming soon.",
    image: "/images/paynix-portrait.jpg",
    icon: WalletCards,
  },
  {
    title: "ACCESS",
    body: "Careful controls, by design.",
    image: "/images/workspace.jpg",
    icon: Fingerprint,
  },
  {
    title: "ACTIVITY",
    body: "Your records, in one place.",
    image: "/images/team.jpg",
    icon: CircleDollarSign,
  },
  {
    title: "ROADMAP",
    body: "Confidential settlement: planned.",
    image: "/images/paynix-portrait.jpg",
    icon: Shield,
  },
];

export interface OrbitHeroProps {
  brand?: string;
  titleLine1?: string;
  titleLine2?: string;
  subtitle?: string;
  primaryCta?: string;
  secondaryCta?: string;
  primaryHref?: string;
  secondaryHref?: string;
  ringSeconds?: number;
  className?: string;
}

export function OrbitHero({
  brand = "PAYNIX",
  titleLine1 = "Money moves.",
  titleLine2 = "Privacy stays.",
  subtitle = "Digital finance, with a more thoughtful feel.",
  primaryCta = "Create your account",
  secondaryCta = "Explore the platform",
  primaryHref = "/register",
  secondaryHref = "#features",
  ringSeconds = 46,
  className,
}: OrbitHeroProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const badgePathId = `paynix-badge-${useId().replace(/:/g, "")}`;
  const safeRingSeconds = Number.isFinite(ringSeconds) && ringSeconds > 0 ? ringSeconds : 46;
  const orbitStyle = { "--orbit-duration": `${safeRingSeconds}s` } as CSSProperties;

  return (
    <section
      aria-labelledby="paynix-hero-title"
      className={`${styles.hero}${className ? ` ${className}` : ""}`}
    >
      <header className={styles.header}>
        <Link aria-label={`${brand} home`} className={styles.brand} href="/">
          <span aria-hidden="true" className={styles.brandIcon}><Shield size={17} strokeWidth={2} /></span>
          <span>{brand}<sup>°</sup></span>
        </Link>

        <nav aria-label="Main navigation" className={styles.navigation}>
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#technology">Technology</a>
          <Link href="/about">About</Link>
        </nav>

        <div className={styles.headerActions}>
          <Link className={styles.signIn} href="/login">Sign in</Link>
          <Link className={styles.appLink} href={primaryHref}>
            Launch app <ArrowUpRight aria-hidden="true" size={14} />
          </Link>
        </div>

        <button
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          className={styles.menuButton}
          onClick={() => setMenuOpen((isOpen) => !isOpen)}
          type="button"
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        {menuOpen && (
          <nav aria-label="Mobile navigation" className={styles.mobileMenu}>
            <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
            <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="#technology" onClick={() => setMenuOpen(false)}>Technology</a>
            <Link href="/about" onClick={() => setMenuOpen(false)}>About</Link>
            <Link href="/login" onClick={() => setMenuOpen(false)}>Sign in</Link>
            <Link className={styles.mobileLaunch} href={primaryHref} onClick={() => setMenuOpen(false)}>
              Launch app <ArrowUpRight aria-hidden="true" size={14} />
            </Link>
          </nav>
        )}
      </header>

      <div className={styles.intro}>
        <p className={styles.kicker}>PRIVATE FINANCE, THOUGHTFULLY BUILT</p>
        <h1 className={styles.title} id="paynix-hero-title">
          <span>{titleLine1}</span>
          <span className={styles.italic}>{titleLine2}</span>
        </h1>
        <p className={styles.subtitle}>{subtitle}</p>
        <div className={styles.actions}>
          <Link className={styles.primaryButton} href={primaryHref}>
            {primaryCta} <ArrowRight aria-hidden="true" size={16} />
          </Link>
          <a className={styles.secondaryButton} href={secondaryHref}>
            <span className={styles.playIcon}><ArrowDownLeft aria-hidden="true" size={13} /></span>
            {secondaryCta}
          </a>
        </div>
      </div>

      <div aria-hidden="true" className={styles.scene}>
        <div className={styles.halo} />
        <div className={styles.haloInner} />
        <div className={styles.orbit} style={orbitStyle}>
          {orbitCards.map(({ title, body, image, icon: Icon }, index) => (
            <div
              className={styles.orbitPanel}
              key={title}
              style={{ "--panel-angle": `${index * 60}deg` } as CSSProperties}
            >
              <div className={styles.panelFace}>
                <span className={styles.panelImage} style={{ backgroundImage: `url("${image}")` }} />
                <span className={styles.panelCopy}>
                  <span className={styles.panelTitle}>{title}</span>
                  <span className={styles.panelBody}>{body}</span>
                </span>
                <span className={styles.panelIcon}><Icon size={14} strokeWidth={1.8} /></span>
              </div>
              <span className={styles.panelBack} />
            </div>
          ))}
        </div>

        <div className={styles.portrait}>
          <div className={styles.portraitGlow} />
          <Image
            alt=""
            className={styles.portraitImage}
            height={1200}
            preload
            sizes="(max-width: 640px) 245px, 340px"
            src="/images/paynix-portrait.jpg"
            width={960}
          />
          <span className={styles.portraitLabel}>A MORE PERSONAL APPROACH</span>
        </div>

        <div className={`${styles.floatingCard} ${styles.leftCard}`}>
          <span className={styles.waveMark}><i /><i /><i /><i /><i /></span>
          <span className={styles.floatTitle}>Money, made<br />more considered.</span>
          <span className={styles.floatText}>Clear records. Your account.</span>
        </div>
        <div className={`${styles.floatingCard} ${styles.rightCard}`}>
          <span className={styles.statusMark}><Check size={14} /></span>
          <span className={styles.floatTitle}>Privacy is<br />the direction.</span>
          <span className={styles.floatText}>FHE is planned, not active.</span>
        </div>

        <svg className={styles.connectorLines} viewBox="0 0 1200 480" preserveAspectRatio="none">
          <path d="M190 180 C230 220 270 255 390 270" />
          <path d="M1010 205 C960 235 930 260 810 275" />
          <circle cx="190" cy="180" r="3" />
          <circle cx="1010" cy="205" r="3" />
        </svg>

        <div className={styles.roundBadge}>
          <svg aria-hidden="true" className={styles.badgeText} viewBox="0 0 100 100">
            <defs><path d="M50 50m-39 0a39 39 0 1 1 78 0a39 39 0 1 1 -78 0" id={badgePathId} /></defs>
            <text><textPath href={`#${badgePathId}`}>A MORE THOUGHTFUL WAY TO MOVE MONEY · </textPath></text>
          </svg>
          <span className={styles.badgeStar}>✳</span>
        </div>
      </div>

      <div className={styles.bottomNotes}>
        <p><span className={styles.noteRule} />Built for what matters.<br /><span className={styles.noteMuted}>Without pretending the future is here.</span></p>
        <p className={styles.phaseNote}><span className={styles.noteRule} />Phase 1 preview<br /><span className={styles.noteMuted}>No blockchain payments or FHE encryption yet.</span></p>
      </div>
    </section>
  );
}

export default OrbitHero;
