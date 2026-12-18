"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, LoaderCircle, ShieldCheck } from "lucide-react";

const CHAIN_NAME = "BNB Smart Chain Testnet";
const LIME = "#C5F467";
const CHARCOAL = "#171914";
const OLIVE = "#858D56";
const IVORY = "#F0EEE5";
const SOFT_WHITE = "#F8F7F0";

function shorten(address: string) {
  return address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "—";
}

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    return body.error?.message || "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

function formatVerifiedAt(value: string) {
  if (!value) return "Verified";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Verified";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function WelcomePanel({
  name,
  email,
  walletAddress,
  provider,
  chainId,
  verifiedAt,
}: {
  name: string;
  email: string;
  walletAddress: string;
  provider: string;
  chainId: number;
  verifiedAt: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function continueToDashboard() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/onboarding/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("We couldn't reach PAYNIX. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      className="min-h-screen font-sans"
      style={{
        backgroundColor: IVORY,
        color: CHARCOAL,
        backgroundImage:
          "linear-gradient(rgba(23,25,20,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(23,25,20,0.035) 1px, transparent 1px)",
        backgroundSize: "72px 72px",
      }}
    >
      <div className="mx-auto flex min-h-screen w-full max-w-[1180px] flex-col px-6 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center justify-between border-b border-[#171914]/15 pb-5">
          <span className="flex items-center gap-2.5 text-sm font-bold uppercase tracking-[0.22em]">
            <span
              className="flex size-8 items-center justify-center rounded-full text-[11px] font-bold"
              style={{ backgroundColor: CHARCOAL, color: LIME }}
            >
              PX
            </span>
            PAYNIX
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: OLIVE }}>
            Onboarding · 02 / 02
          </span>
        </header>

        <div className="grid flex-1 gap-10 py-10 sm:py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
          <section>
            <div
              className="mb-7 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em]"
              style={{ backgroundColor: LIME, color: CHARCOAL }}
            >
              <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
              Wallet verified
            </div>
            <h1 className="max-w-[12ch] font-serif text-[clamp(2.75rem,6vw,5rem)] leading-[0.98] tracking-[-0.03em]">
              You&apos;re cleared for the workspace.
            </h1>
            <p className="mt-6 max-w-[46ch] text-[15px] leading-7 text-[#171914]/70">
              {name.split(" ")[0]}, your wallet ownership is confirmed. This proof stays on your
              account, so you won&apos;t need to sign again on future visits.
            </p>

            <dl className="mt-9 grid max-w-[420px] grid-cols-2 gap-x-6 gap-y-5 border-t border-[#171914]/15 pt-6">
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: OLIVE }}>
                  Identity
                </dt>
                <dd className="mt-1 truncate text-sm font-medium">{name}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: OLIVE }}>
                  Email
                </dt>
                <dd className="mt-1 truncate text-sm font-medium">{email}</dd>
              </div>
            </dl>
          </section>

          <section
            className="rounded-[22px] border border-[#171914]/12 p-6 shadow-[0_28px_80px_rgba(23,25,20,0.10)] sm:p-8"
            style={{ backgroundColor: SOFT_WHITE }}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#171914]/12 pb-5">
              <h2 className="font-serif text-2xl tracking-[-0.02em]">Onboarding summary</h2>
              <ShieldCheck className="size-5" style={{ color: OLIVE }} aria-hidden="true" />
            </div>

            <dl className="divide-y divide-[#171914]/10">
              <SummaryRow label="Wallet" value={shorten(walletAddress)} mono />
              <SummaryRow label="Provider" value={provider} />
              <SummaryRow label="Network" value={`${CHAIN_NAME} · ${chainId}`} />
              <SummaryRow label="Verification" value="Signature verified" verified />
              <SummaryRow label="Verified on" value={formatVerifiedAt(verifiedAt)} />
            </dl>

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-[#b4532a]/25 bg-[#b4532a]/8 px-4 py-3 text-sm leading-6 text-[#8f3d1d]"
              >
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={continueToDashboard}
              disabled={busy}
              className="mt-7 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171914] focus-visible:ring-offset-2"
              style={{ backgroundColor: CHARCOAL, color: LIME }}
            >
              {busy ? (
                <>
                  <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                  Opening dashboard…
                </>
              ) : (
                <>
                  Continue to Dashboard
                  <ArrowRight className="size-4" aria-hidden="true" />
                </>
              )}
            </button>
            <p className="mt-4 text-center text-[11px] leading-5 text-[#171914]/50">
              Continuing saves your onboarding completion to your PAYNIX account.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}

function SummaryRow({
  label,
  value,
  mono = false,
  verified = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  verified?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <dt className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: OLIVE }}>
        {label}
      </dt>
      <dd
        className={`flex items-center gap-2 text-right text-sm font-medium ${mono ? "font-mono" : ""}`}
      >
        {verified && (
          <span
            className="flex size-4 items-center justify-center rounded-full"
            style={{ backgroundColor: LIME }}
          >
            <Check className="size-3" strokeWidth={3} aria-hidden="true" />
          </span>
        )}
        {value}
      </dd>
    </div>
  );
}
