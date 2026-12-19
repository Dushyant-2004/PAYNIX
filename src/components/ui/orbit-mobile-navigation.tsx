"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import styles from "./orbit-cards-hero.module.css";

export function OrbitMobileNavigation({
  primaryHref,
  primaryCta,
  profile = null,
}: {
  primaryHref: string;
  primaryCta: string;
  profile?: { name: string } | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const profileInitial = profile?.name.trim().slice(0, 1).toUpperCase() || "P";

  return (
    <>
      <button
        aria-controls="paynix-mobile-navigation"
        aria-expanded={menuOpen}
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        className={styles.menuButton}
        onClick={() => setMenuOpen((isOpen) => !isOpen)}
        type="button"
      >
        {menuOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      {menuOpen && (
        <nav
          id="paynix-mobile-navigation"
          aria-label="Mobile navigation"
          className={styles.mobileMenu}
        >
          <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#technology" onClick={() => setMenuOpen(false)}>Technology</a>
          <Link href="/about" onClick={() => setMenuOpen(false)}>About</Link>
          {profile ? (
            <Link className={styles.mobileProfile} href="/dashboard" onClick={() => setMenuOpen(false)}>
              <span aria-hidden="true" className={styles.profileAvatar}>{profileInitial}</span>
              <span className={styles.profileMeta}>
                <span className={styles.profileName}>{profile.name}</span>
                <span className={styles.profileStatus}>Verified account</span>
              </span>
            </Link>
          ) : (
            <Link href="/login" onClick={() => setMenuOpen(false)}>Sign in</Link>
          )}
          <Link
            className={styles.mobileLaunch}
            href={primaryHref}
            onClick={() => setMenuOpen(false)}
          >
            {primaryCta} <ArrowUpRight aria-hidden="true" size={16} />
          </Link>
        </nav>
      )}
    </>
  );
}
