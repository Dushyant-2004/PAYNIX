"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Eye, EyeOff, KeyRound, LoaderCircle } from "lucide-react";
import { MagicLinkOtpLogin, type MagicLinkStatus, type MagicLinkStep } from "@/components/ui/magic-link-otp-login";

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    return body.error?.message || "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

const GOOGLE_ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in isn't configured yet. Add your Google OAuth keys to enable it.",
  google_denied: "Google sign-in was cancelled.",
  google_state: "Google sign-in expired. Please try again.",
  google_email_unverified: "Your Google email isn't verified.",
  google_link_required:
    "Verify this email with a sign-in code first, then connect Google from your account.",
  google_conflict: "This Google account can't be linked to that PAYNIX account. Sign in another way or contact support.",
  google_failed: "Couldn't complete Google sign-in. Please try again.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

function PasswordLogin({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      router.replace("/onboarding/wallet");
      router.refresh();
    } catch {
      setError("We couldn't reach PAYNIX. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-[525px] rounded-[30px] border border-border bg-card text-card-foreground shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-3 border-b border-border px-7 py-4">
        <span className="flex items-center gap-2.5 text-base font-semibold">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ArrowUpRight className="size-5" strokeWidth={2.5} /></span>
          PAYNIX
        </span>
        <span className="rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">Password</span>
      </div>
      <form onSubmit={submit} className="px-7 py-6 sm:px-8" aria-busy={busy}>
        <h2 className="text-[34px] font-semibold leading-tight tracking-tight">Sign in with password.</h2>
        <p className="mt-2 text-[15px] leading-6 text-muted-foreground">Use the email and password linked to your account.</p>
        <label htmlFor="password-email" className="mb-2 mt-6 block text-sm font-medium">Email address</label>
        <input id="password-email" type="email" required autoComplete="email" value={email} disabled={busy} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className={`h-[60px] w-full rounded-xl border border-border bg-background px-4 text-base placeholder:text-muted-foreground disabled:opacity-60 ${FOCUS}`} />
        <label htmlFor="password-value" className="mb-2 mt-4 block text-sm font-medium">Password</label>
        <span className="relative block">
          <input id="password-value" type={visible ? "text" : "password"} required autoComplete="current-password" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" className={`h-[60px] w-full rounded-xl border border-border bg-background px-4 pr-11 text-base placeholder:text-muted-foreground disabled:opacity-60 ${FOCUS}`} />
          <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </span>
        {error && <p role="alert" className="mt-3 text-sm leading-6 text-chart-5">{error}</p>}
        <button type="submit" disabled={busy} className={`mt-5 flex h-[60px] w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-70 ${FOCUS}`}>
          {busy ? <><LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />Signing in…</> : <>Sign in <ArrowRight aria-hidden="true" className="size-5" /></>}
        </button>
        <button type="button" disabled={busy} onClick={onBack} className={`mx-auto mt-3 flex items-center gap-1.5 rounded px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50 ${FOCUS}`}>
          <KeyRound className="size-4" aria-hidden="true" /> Use a magic link instead
        </button>
      </form>
    </div>
  );
}

export function LoginForm({ errorReason = "" }: { errorReason?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<MagicLinkStep>("email");
  const [status, setStatus] = useState<MagicLinkStatus>("idle");
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"magic" | "password">("magic");
  const [successName, setSuccessName] = useState("");
  const googleError = GOOGLE_ERRORS[errorReason] ?? "";

  async function requestCode(targetEmail: string) {
    setError("");
    setStatus("sending");
    const response = await fetch("/api/auth/otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: targetEmail }),
    });
    if (!response.ok) {
      const message = await readError(response);
      setError(message);
      setStatus("error");
      throw new Error(message);
    }
    const body = (await response.json().catch(() => ({}))) as { verified?: boolean; user?: { name?: string } };
    if (body.verified) {
      setSuccessName(body.user?.name ?? "");
      window.setTimeout(() => {
        router.replace("/onboarding/wallet");
        router.refresh();
      }, 1600);
      return;
    }
    setStatus("idle");
  }

  async function verifyCode(nextCode: string) {
    setError("");
    setStatus("verifying");
    const response = await fetch("/api/auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code: nextCode }),
    });
    if (!response.ok) {
      const message = await readError(response);
      setError(message);
      setStatus("error");
      return false;
    }
    const body = (await response.json().catch(() => ({}))) as { user?: { name?: string } };
    setSuccessName(body.user?.name ?? "");
    setStatus("idle");
    setCode("");
    // Let the success screen animate in before leaving for the dashboard.
    window.setTimeout(() => {
      router.replace("/onboarding/wallet");
      router.refresh();
    }, 1800);
    return true;
  }

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-start gap-5 bg-background px-4 py-3 font-sans text-foreground sm:justify-center sm:py-6 [--background:#141414] [--card:#171717] [--card-foreground:#f5f5f5] [--foreground:#f5f5f5] [--border:#ffffff1f] [--muted-surface:#202020] [--muted-foreground:#a3a3a3] [--primary:#e5e5e5] [--primary-foreground:#111111] [--ring:#00bd83] [--chart-2:#00bd83] [--chart-3:#f0c84b]">
      <div className="flex w-full max-w-[525px] items-center justify-between px-1 text-xs font-medium uppercase tracking-[.16em] text-muted-foreground">
        <span>Magic link + one-time code</span>
        <span className="rounded border border-border px-1.5 py-0.5 text-[11px] tracking-[.08em]">Secure sign-in</span>
      </div>

      <div className="w-full max-w-[525px]">
        {mode === "magic" ? (
          <MagicLinkOtpLogin
            email={email}
            onEmailChange={(next) => { setEmail(next); setError(""); setStatus("idle"); }}
            code={code}
            onCodeChange={(next) => { setCode(next); setError(""); if (status === "error") setStatus("idle"); }}
            step={step}
            onStepChange={setStep}
            status={status}
            error={error}
            onSendLink={requestCode}
            onResend={requestCode}
            onVerifyCode={verifyCode}
            onUsePassword={() => setMode("password")}
            appName="PAYNIX"
            successTitle={successName ? `You're in, ${successName.split(" ")[0]}` : "You're in"}
            logo={<ArrowUpRight className="size-4" strokeWidth={2.5} />}
            className="max-w-[525px]"
          />
        ) : (
          <PasswordLogin onBack={() => setMode("magic")} />
        )}
      </div>

      <div className="w-full max-w-[525px] space-y-3">
        {googleError && (
          <p role="alert" className="rounded-xl border border-chart-5/25 bg-chart-5/10 px-3.5 py-2.5 text-center text-xs text-chart-5">
            {googleError}
          </p>
        )}
        <a
          href="/api/auth/google"
          className="flex h-14 w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-card text-base font-medium text-card-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <span aria-hidden="true" className="text-lg font-bold leading-none text-[#4285f4]">G</span>
          Continue with Google
        </a>
        <div className="flex w-full items-center justify-between gap-3 px-1 text-[11px] text-muted-foreground">
          <p>Passwordless by default · New here? Any method above creates your account.</p>
          <Link href="/" className="flex shrink-0 items-center gap-1 rounded px-1 py-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeft className="size-3" aria-hidden="true" /> Home
          </Link>
        </div>
      </div>
    </main>
  );
}
