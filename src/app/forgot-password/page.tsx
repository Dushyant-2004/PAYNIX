import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";

export const metadata = { title: "Password recovery" };

export default function ForgotPasswordPage() {
  return (
    <main className="page-shell min-h-screen py-8">
      <Link href="/" aria-label="PAYNIX home"><BrandMark /></Link>
      <section className="mx-auto max-w-md py-28">
        <div className="grid size-12 place-items-center rounded-xl border border-violet-200/15 bg-violet-300/[0.06] text-violet-200">
          <Mail size={21} />
        </div>
        <p className="eyebrow mt-7">Account recovery</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.045em] text-white">Password reset isn&apos;t enabled yet.</h1>
        <p className="mt-4 text-sm leading-6 text-slate-400">
          PAYNIX does not have a configured email delivery service in Phase 1. We won&apos;t ask for your password or expose a reset token. Contact your account administrator for help.
        </p>
        <Link className="button-quiet mt-7" href="/login"><ArrowLeft size={15} /> Return to sign in</Link>
      </section>
    </main>
  );
}
