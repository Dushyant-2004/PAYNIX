import Link from "next/link";
import {
  ArrowRight,
  Check,
  CircleDollarSign,
  Fingerprint,
  LockKeyhole,
  Users,
} from "lucide-react";
import { OrbitHero } from "@/components/ui/orbit-cards-hero";
import styles from "./landing-page.module.css";

const features = [
  {
    icon: LockKeyhole,
    number: "01",
    title: "Confidential payments",
    description:
      "A private-by-design payment experience is in development. Phase 1 stores ordinary application records only.",
  },
  {
    icon: Users,
    number: "02",
    title: "Private payroll",
    description:
      "Organize employee and payroll records without pretending a payment has been sent.",
  },
  {
    icon: Fingerprint,
    number: "03",
    title: "Clear account controls",
    description:
      "Thoughtful permissions and privacy-preserving workflows are part of the future roadmap.",
  },
];

const steps = [
  {
    number: "01",
    title: "Verify",
    description:
      "Create a secure account and verify a MetaMask wallet on BNB Smart Chain Testnet.",
  },
  {
    number: "02",
    title: "Prepare",
    description: "Review recipients, employees, and records before you take an action.",
  },
  {
    number: "03",
    title: "Transact",
    description: "Confidential on-chain settlement is a future milestone, not a Phase 1 feature.",
  },
];

export function LandingPage({ profile = null }: { profile?: { name: string } | null }) {
  const primaryHref = profile ? "/dashboard" : "/login";
  const primaryCta = profile ? "Open dashboard" : "Create your account";

  return (
    <main className={styles.marketingPage}>
      <OrbitHero
        brand="PAYNIX"
        titleLine1="Money moves."
        titleLine2="Privacy stays."
        subtitle="A more thoughtful way to manage digital finance."
        primaryCta={primaryCta}
        secondaryCta="Explore the platform"
        primaryHref={primaryHref}
        secondaryHref="#features"
        profile={profile}
      />

      <section className={styles.featureSection} id="features">
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>What we are building</p>
          <h2>Financial tools should reveal less.</h2>
          <p>
            Public ledgers can expose transaction history and balances. PAYNIX is
            designed around the idea that financial privacy deserves deliberate
            product and protocol choices.
          </p>
        </div>
        <div className={styles.featureGrid}>
          {features.map(({ icon: Icon, number, title, description }) => (
            <article className={styles.featureCard} key={number}>
              <span className={styles.featureIcon}><Icon size={20} strokeWidth={1.7} /></span>
              <span className={styles.cardNumber}>{number}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.processSection} id="how-it-works">
        <div className={styles.processIntro}>
          <div>
            <p className={styles.eyebrow}>A deliberate journey</p>
            <h2>Privacy is a process.</h2>
          </div>
          <p>
            The product is being built in stages. The current release focuses on
            a secure account and record-management foundation.
          </p>
        </div>
        <div className={styles.steps}>
          {steps.map(({ number, title, description }) => (
            <article className={styles.step} key={number}>
              <span>{number}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.technologySection} id="technology">
        <div>
          <p className={styles.eyebrow}>Technology, thoughtfully</p>
          <h2>Privacy should be built on real cryptography.</h2>
        </div>
        <div className={styles.technologyCard}>
          <div className={styles.technologyTitle}>
            <span><CircleDollarSign size={23} strokeWidth={1.5} /></span>
            <h3>Exploring Zama FHE technology</h3>
          </div>
          <p>
            Fully Homomorphic Encryption (FHE) can enable computation on
            encrypted data without revealing the underlying values. PAYNIX plans
            to evaluate Zama&apos;s FHEVM for future confidential on-chain
            workflows.
          </p>
          <div className={styles.disclosure}>
            <Check aria-hidden="true" size={17} />
            <p>
              <strong>Current state:</strong> no Zama contracts, FHE computation, or on-chain
              transfers are implemented. Wallet connection currently proves wallet ownership on
              BNB Smart Chain Testnet and shows its native testnet balance; Phase 1 records are
              ordinary MongoDB data.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.ctaSection}>
        <div>
          <p className={styles.eyebrow}>Take the first step</p>
          <h2>The future of finance doesn&apos;t need an audience.</h2>
        </div>
        <Link className={styles.ctaLink} href={primaryHref}>
          {profile ? "Open your dashboard" : "Create your account"} <ArrowRight size={16} />
        </Link>
      </section>

      <footer className={styles.footer}>
        <Link className={styles.footerBrand} href="/" aria-label="PAYNIX home">
          <span aria-hidden="true"><LockKeyhole size={15} /></span> PAYNIX
        </Link>
        <p>Phase 1 preview · No financial or encryption guarantees are made.</p>
        <nav aria-label="Footer navigation">
          <Link href="/about">About</Link>
          <Link href={primaryHref}>{profile ? "Dashboard" : "Sign in"}</Link>
        </nav>
      </footer>
    </main>
  );
}
