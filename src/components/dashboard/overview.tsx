"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CirclePlus,
  Eye,
  EyeOff,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";

type ActivityItem = {
  id: string;
  receiver: string;
  description: string;
  amount: string;
  tokenSymbol: string;
  status: string;
  createdAt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseActivity(value: unknown): ActivityItem[] {
  if (!isRecord(value) || !Array.isArray(value.items)) return [];
  return value.items.flatMap((item): ActivityItem[] => {
    if (!isRecord(item) || typeof item.id !== "string") return [];
    return [{
      id: item.id,
      receiver: typeof item.receiver === "string" ? item.receiver : "",
      description: typeof item.description === "string" ? item.description : "",
      amount: typeof item.amount === "string" ? item.amount : "",
      tokenSymbol: typeof item.tokenSymbol === "string" ? item.tokenSymbol : "",
      status: typeof item.status === "string" ? item.status : "pending",
      createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
    }];
  });
}

function parseTotal(value: unknown, fallback: number): number {
  if (isRecord(value) && isRecord(value.pagination) && typeof value.pagination.total === "number") {
    return value.pagination.total;
  }
  return fallback;
}

function statusClass(status: string) {
  if (status === "completed") return "text-leaf";
  if (status === "failed") return "text-danger";
  return "text-mutedtext";
}

function formatDate(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const actionCards = [
  {
    icon: CirclePlus,
    title: "Create a payment record",
    description: "Prepare a recipient, amount and token. Saves a database record — no funds are sent.",
    cta: "New payment",
    href: "/dashboard/payments",
  },
  {
    icon: Users,
    title: "Add your team",
    description: "Keep employee roles, salaries and wallet addresses in one workspace.",
    cta: "Manage employees",
    href: "/dashboard/employees",
  },
  {
    icon: Wallet,
    title: "Explore payroll",
    description: "Create a payroll draft from selected employee records. Nothing is sent automatically.",
    cta: "Open payroll",
    href: "/dashboard/payroll",
  },
];

export function DashboardOverview({ name }: { name: string }) {
  const [showBalance, setShowBalance] = useState(true);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [paymentsCount, setPaymentsCount] = useState<number | null>(null);
  const [employeesCount, setEmployeesCount] = useState<number | null>(null);
  const [walletBalance, setWalletBalance] = useState<{ formatted: string; symbol: string } | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [balanceError, setBalanceError] = useState("");
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState("");
  const firstName = name.split(" ")[0] || "there";

  useEffect(() => {
    let cancelled = false;
    async function loadOverview() {
      try {
        const response = await fetch("/api/payments?limit=6", { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load activity.");
        const body: unknown = await response.json();
        if (!cancelled) {
          const items = parseActivity(body);
          setActivity(items);
          setPaymentsCount(parseTotal(body, items.length));
        }
      } catch {
        if (!cancelled) setActivityError("Activity could not be loaded right now.");
      } finally {
        if (!cancelled) setActivityLoading(false);
      }
      try {
        const response = await fetch("/api/wallet/balance", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            isRecord(body) && isRecord(body.error) && typeof body.error.message === "string"
              ? body.error.message
              : "Live wallet balance is unavailable.",
          );
        }
        if (!cancelled && isRecord(body) && isRecord(body.balance)) {
          const { formatted, symbol } = body.balance;
          if (typeof formatted === "string" && typeof symbol === "string") {
            setWalletBalance({ formatted, symbol });
          }
        }
      } catch (balanceLoadError) {
        if (!cancelled) {
          setBalanceError(
            balanceLoadError instanceof Error
              ? balanceLoadError.message
              : "Live wallet balance is unavailable.",
          );
        }
      } finally {
        if (!cancelled) setBalanceLoading(false);
      }
      try {
        const response = await fetch("/api/employees?limit=1", { cache: "no-store" });
        if (!response.ok) return;
        const body: unknown = await response.json();
        if (!cancelled) setEmployeesCount(parseTotal(body, 0));
      } catch {
        // Count stays blank when the employee summary is unavailable.
      }
    }
    void loadOverview();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <div className="dash-rise">
        <p className="text-base text-mutedtext">Hello, {firstName} 👋</p>
        <h1 className="mt-1 text-4xl font-bold tracking-[-0.03em] text-inktext sm:text-[2.4rem]">Welcome back to PAYNIX</h1>
        <p className="mt-1.5 text-base text-mutedtext">Here&apos;s what&apos;s happening with your workspace today.</p>
      </div>

      <div className="dash-rise dash-rise-delay-1 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <section className="rounded-2xl border border-edge bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,30,0.04)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base text-mutedtext">Available balance</p>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-dark"><Wallet className="size-[18px]" /></span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <p className="font-mono text-3xl font-bold tracking-[-0.03em] text-inktext sm:text-[2.1rem]" aria-live="polite">
              {showBalance && walletBalance
                ? `${walletBalance.formatted} ${walletBalance.symbol}`
                : showBalance && balanceLoading
                  ? "Loading…"
                  : showBalance
                    ? "—"
                    : "••••••••"}
            </p>
            <button
              aria-label={showBalance ? "Hide balance" : "Show balance"}
              aria-pressed={showBalance}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-mutedtext transition-colors hover:bg-mist hover:text-inktext focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf"
              onClick={() => setShowBalance((visible) => !visible)}
              type="button"
            >
              {showBalance ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
            </button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-mutedtext">
            <span aria-hidden="true" className={`size-1.5 rounded-full ${balanceError ? "bg-danger" : "bg-leaf"}`} />
            {balanceError || `Live balance · BNB Smart Chain Testnet`}
          </p>
        </section>

        <section className="rounded-2xl border border-edge bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,30,0.04)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base text-mutedtext">Payment records</p>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-dark"><ArrowLeftRight className="size-[18px]" /></span>
          </div>
          <p className="mt-2 text-3xl font-bold tracking-[-0.03em] text-inktext sm:text-[2.1rem]">{paymentsCount === null ? "—" : paymentsCount}</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-mutedtext"><span aria-hidden="true" className="size-1.5 rounded-full bg-leaf" /> Saved in your workspace</p>
        </section>

        <section className="rounded-2xl border border-edge bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,30,0.04)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base text-mutedtext">Team members</p>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-dark"><Users className="size-[18px]" /></span>
          </div>
          <p className="mt-2 text-3xl font-bold tracking-[-0.03em] text-inktext sm:text-[2.1rem]">{employeesCount === null ? "—" : employeesCount}</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-mutedtext"><span aria-hidden="true" className="size-1.5 rounded-full bg-leaf" /> Employee records</p>
        </section>

        <section className="rounded-2xl border border-edge bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,30,0.04)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base text-mutedtext">FHE layer</p>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-dark"><ShieldCheck className="size-[18px]" /></span>
          </div>
          <p className="mt-2 text-3xl font-bold tracking-[-0.03em] text-inktext sm:text-[2.1rem]">Payroll only</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-mutedtext"><span aria-hidden="true" className="size-1.5 rounded-full bg-leaf" /> Requires your contract deployment</p>
        </section>
      </div>

      <section className="dash-rise dash-rise-delay-1 rounded-2xl border border-edge bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,30,0.04)] md:p-6">
        <h2 className="text-lg font-semibold text-inktext">Get the most out of PAYNIX</h2>
        <p className="mt-1 text-base text-mutedtext">Complete these steps to unlock the full power of your workspace.</p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {actionCards.map(({ icon: Icon, title, description, cta, href }) => (
            <div className="flex flex-col rounded-xl border border-edge bg-mist/60 p-5" key={title}>
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-leaf-soft text-leaf-dark"><Icon className="size-[18px]" /></span>
              <h3 className="mt-4 text-base font-semibold text-inktext">{title}</h3>
              <p className="mt-1.5 flex-1 text-sm leading-5 text-mutedtext">{description}</p>
              <Link
                className="mt-4 inline-flex h-9 w-fit items-center justify-center rounded-lg bg-leaf-soft px-3.5 text-sm font-medium text-leaf-dark transition-colors hover:bg-leaf-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                href={href}
              >
                {cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <div className="dash-rise dash-rise-delay-2 grid gap-4 xl:grid-cols-[1.45fr_.55fr]">
        <section className="min-w-0 rounded-2xl border border-edge bg-surface p-5 shadow-[0_1px_2px_rgba(16,40,30,0.04)] md:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-inktext">Recent activity</h2>
              <p className="mt-1 text-sm text-mutedtext">Latest payment records from your account</p>
            </div>
            <Link className="shrink-0 rounded text-base font-medium text-leaf-dark transition-colors hover:text-leaf focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf" href="/dashboard/activity">
              View all
            </Link>
          </div>

          {activityLoading ? (
            <div aria-label="Loading activity" className="mt-6 space-y-4" role="status">
              {[0, 1, 2].map((item) => (
                <div className="flex animate-pulse items-center gap-3" key={item}>
                  <span className="size-9 rounded-full bg-ink-3" />
                  <span className="h-3 flex-1 rounded bg-ink-3" />
                  <span className="h-3 w-14 rounded bg-ink-3" />
                </div>
              ))}
            </div>
          ) : activityError ? (
            <p className="mt-6 rounded-xl border border-edge bg-mist p-4 text-sm text-danger" role="alert">{activityError}</p>
          ) : activity.length === 0 ? (
            <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-edge px-4 py-9 text-center">
              <span className="grid size-11 place-items-center rounded-full bg-ink-3 text-mutedtext">
                <Activity className="size-4" aria-hidden="true" />
              </span>
              <p className="mt-4 text-base font-medium text-inktext">No activity yet.</p>
              <p className="mt-1 text-sm leading-5 text-mutedtext">Payment records you create will appear here.</p>
              <Link className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-leaf-soft px-3.5 text-sm font-medium text-leaf-dark transition-colors hover:bg-leaf-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-surface" href="/dashboard/payments">
                Prepare payment <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ol className="mt-4">
              {activity.map((item) => (
                <li className="flex items-center gap-3 border-b border-edge py-3.5 last:border-0 last:pb-0" key={item.id}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-dark">
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-medium text-inktext">{item.receiver || "Payment record"}</p>
                    <p className="mt-0.5 truncate text-sm text-mutedtext">{item.description || "Payment record"}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="whitespace-nowrap font-mono text-base font-medium text-inktext">{item.amount} {item.tokenSymbol}</p>
                    <p className={`mt-0.5 text-sm capitalize ${statusClass(item.status)}`}>
                      {item.status}{formatDate(item.createdAt) ? ` · ${formatDate(item.createdAt)}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="flex flex-col items-center justify-center rounded-2xl border border-edge bg-surface p-6 text-center shadow-[0_1px_2px_rgba(16,40,30,0.04)]">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-leaf-soft text-leaf-dark">
            <ShieldCheck className="size-7" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-inktext">Your security is our priority</h2>
          <p className="mt-2 max-w-xs text-base leading-6 text-mutedtext">
            Sessions are protected and records stay scoped to your account. Confidential payroll uses encrypted on-chain commitments once your contract is deployed and configured; MongoDB payroll records remain plaintext.
          </p>
          <Link className="mt-4 inline-flex items-center gap-1.5 rounded text-base font-medium text-leaf-dark transition-colors hover:text-leaf focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf" href="/dashboard/settings">
            Account settings <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
