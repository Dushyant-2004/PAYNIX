"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { loginSchema, registerSchema } from "@/lib/validation/schemas";

type Mode = "login" | "register";
type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

function useAuthRequest(mode: Mode) {
  const router = useRouter();
  const [requestError, setRequestError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(values: LoginValues | RegisterValues) {
    setRequestError("");
    setSubmitting(true);
    try {
      const response = await fetch(`/api/auth/${mode === "register" ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof body.error === "object" &&
          body.error !== null &&
          "message" in body.error &&
          typeof body.error.message === "string"
            ? body.error.message
            : "Unable to continue. Please try again.";
        setRequestError(message);
        return;
      }

      router.replace("/onboarding/wallet");
      router.refresh();
    } catch {
      setRequestError("We couldn’t reach PAYNIX. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return { requestError, submitting, submit };
}

function AuthFrame({
  mode,
  children,
}: {
  mode: Mode;
  children: React.ReactNode;
}) {
  const isRegister = mode === "register";
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_.95fr]">
      <aside className="relative hidden overflow-hidden border-r soft-rule bg-[#0b1020] p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -left-36 top-28 size-[480px] rounded-full bg-violet-600/10 blur-[130px]" />
        <Link className="relative" href="/"><BrandMark /></Link>
        <div className="relative max-w-lg pb-16">
          <p className="eyebrow">PAYNIX / PHASE 01</p>
          <h1 className="mt-5 text-5xl font-semibold leading-[1.08] tracking-[-0.06em] text-white">
            A calmer way to manage digital finance.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-7 text-slate-400">
            A secure account foundation today. Confidential settlement remains a future milestone.
          </p>
          <div className="mt-10 flex items-center gap-3 text-xs text-slate-400">
            <ShieldCheck size={17} className="text-cyan-200" />
            Passwords are hashed. Sessions stay in secure, HTTP-only cookies.
          </div>
        </div>
        <p className="relative text-xs text-slate-600">PAYNIX — Money moves. Privacy stays.</p>
      </aside>

      <section className="flex flex-col px-6 py-7 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between lg:justify-end">
          <Link className="lg:hidden" href="/"><BrandMark /></Link>
          <Link className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white" href="/">
            <ArrowLeft size={14} /> Back to home
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-[410px] flex-1 flex-col justify-center py-14">
          <p className="eyebrow">{isRegister ? "Create your account" : "Welcome back"}</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.045em] text-white">
            {isRegister ? "Start with PAYNIX." : "Sign in to PAYNIX."}
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            {isRegister ? "Your account is the first step. No wallet or seed phrase required." : "Use the email and password linked to your account."}
          </p>
          {children}
          <p className="mt-7 text-center text-sm text-slate-400">
            {isRegister ? "Already have an account?" : "New to PAYNIX?"}{" "}
            <Link className="font-medium text-violet-200 hover:text-white" href={isRegister ? "/login" : "/register"}>
              {isRegister ? "Sign in" : "Create account"}
            </Link>
          </p>
          <p className="mt-8 text-center text-[0.68rem] leading-5 text-slate-600">
            Phase 1 uses standard database records. No blockchain transfers or FHE encryption are active.
          </p>
        </div>
      </section>
    </main>
  );
}

function LoginForm() {
  const auth = useAuthRequest("login");
  const [visible, setVisible] = useState(false);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  return (
    <AuthFrame mode="login">
      <form className="mt-8 space-y-5" onSubmit={form.handleSubmit(auth.submit)}>
        <label className="block">
          <span className="mb-2 block text-xs font-medium text-slate-300">Email address</span>
          <input autoComplete="email" className="w-full rounded-lg border soft-rule bg-white/[0.03] px-3.5 py-3 text-sm text-white placeholder:text-slate-600" placeholder="name@example.com" type="email" {...form.register("email")} />
          {form.formState.errors.email && <span className="mt-1.5 block text-xs text-rose-300">{form.formState.errors.email.message}</span>}
        </label>
        <label className="block">
          <span className="mb-2 block text-xs font-medium text-slate-300">Password</span>
          <span className="relative block">
            <input autoComplete="current-password" className="w-full rounded-lg border soft-rule bg-white/[0.03] px-3.5 py-3 pr-11 text-sm text-white placeholder:text-slate-600" placeholder="Your password" type={visible ? "text" : "password"} {...form.register("password")} />
            <button aria-label={visible ? "Hide password" : "Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200" onClick={() => setVisible(!visible)} type="button">
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
          {form.formState.errors.password && <span className="mt-1.5 block text-xs text-rose-300">{form.formState.errors.password.message}</span>}
        </label>
        <div className="text-right">
          <Link className="text-xs text-violet-200 hover:text-violet-100" href="/forgot-password">Forgot password?</Link>
        </div>
        <AuthError message={auth.requestError} />
        <AuthSubmit label="Sign in" submitting={auth.submitting} />
      </form>
    </AuthFrame>
  );
}

function RegisterForm() {
  const auth = useAuthRequest("register");
  const [visible, setVisible] = useState(false);
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  return (
    <AuthFrame mode="register">
      <form className="mt-8 space-y-5" onSubmit={form.handleSubmit(auth.submit)}>
        <label className="block">
          <span className="mb-2 block text-xs font-medium text-slate-300">Full name</span>
          <input autoComplete="name" className="w-full rounded-lg border soft-rule bg-white/[0.03] px-3.5 py-3 text-sm text-white placeholder:text-slate-600" placeholder="Your name" {...form.register("name")} />
          {form.formState.errors.name && <span className="mt-1.5 block text-xs text-rose-300">{form.formState.errors.name.message}</span>}
        </label>
        <label className="block">
          <span className="mb-2 block text-xs font-medium text-slate-300">Email address</span>
          <input autoComplete="email" className="w-full rounded-lg border soft-rule bg-white/[0.03] px-3.5 py-3 text-sm text-white placeholder:text-slate-600" placeholder="name@example.com" type="email" {...form.register("email")} />
          {form.formState.errors.email && <span className="mt-1.5 block text-xs text-rose-300">{form.formState.errors.email.message}</span>}
        </label>
        <label className="block">
          <span className="mb-2 block text-xs font-medium text-slate-300">Password</span>
          <span className="relative block">
            <input autoComplete="new-password" className="w-full rounded-lg border soft-rule bg-white/[0.03] px-3.5 py-3 pr-11 text-sm text-white placeholder:text-slate-600" placeholder="At least 12 characters" type={visible ? "text" : "password"} {...form.register("password")} />
            <button aria-label={visible ? "Hide password" : "Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200" onClick={() => setVisible(!visible)} type="button">
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
          {form.formState.errors.password && <span className="mt-1.5 block text-xs text-rose-300">{form.formState.errors.password.message}</span>}
        </label>
        <AuthError message={auth.requestError} />
        <AuthSubmit label="Create account" submitting={auth.submitting} />
      </form>
    </AuthFrame>
  );
}

function AuthError({ message }: { message: string }) {
  if (!message) return null;
  return <p className="rounded-lg border border-rose-300/15 bg-rose-300/[0.06] px-3.5 py-3 text-sm text-rose-200" role="alert">{message}</p>;
}

function AuthSubmit({ label, submitting }: { label: string; submitting: boolean }) {
  return (
    <button className="button-primary w-full" disabled={submitting} type="submit">
      {submitting ? "Please wait…" : label}
      {!submitting && <ArrowRight size={16} />}
    </button>
  );
}

export function AuthForm({ mode }: { mode: Mode }) {
  return mode === "register" ? <RegisterForm /> : <LoginForm />;
}
