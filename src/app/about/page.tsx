import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";

export const metadata = { title: "About PAYNIX" };

export default function AboutPage() {
  return (
    <main className="page-shell min-h-screen py-8">
      <Link href="/" aria-label="PAYNIX home"><BrandMark /></Link>
      <article className="mx-auto max-w-3xl py-24">
        <Link className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white" href="/">
          <ArrowLeft size={15} /> Back home
        </Link>
        <p className="eyebrow mt-12">About PAYNIX</p>
        <h1 className="mt-4 text-5xl font-semibold tracking-[-0.06em] text-white">Money moves. Privacy stays.</h1>
        <p className="mt-7 text-lg leading-8 text-slate-300">
          PAYNIX is an early-stage product exploring how digital financial tools can be designed with privacy and clear user control in mind.
        </p>
        <div className="glass-panel mt-10 rounded-2xl p-6">
          <div className="flex items-start gap-4">
            <ShieldCheck className="mt-1 shrink-0 text-cyan-200" size={23} />
            <div>
              <h2 className="font-semibold text-white">What exists today</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Phase 1 provides account authentication (email one-time code, Google OAuth, and password sign-in for existing accounts), MetaMask wallet ownership verification on BNB Smart Chain Testnet with live native testnet balance reading, and application records. It does not execute blockchain payments, transfer funds, deploy contracts, or encrypt financial values with FHE. Database records are ordinary data and should not be treated as confidential.
              </p>
            </div>
          </div>
        </div>
      </article>
    </main>
  );
}
