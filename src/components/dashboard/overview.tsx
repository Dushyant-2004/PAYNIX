"use client";

import Link from "next/link";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CirclePlus, LockKeyhole, Users } from "lucide-react";

const chartData = [
  { day: "Mon", received: 22, sent: 14 },
  { day: "Tue", received: 29, sent: 23 },
  { day: "Wed", received: 18, sent: 17 },
  { day: "Thu", received: 38, sent: 25 },
  { day: "Fri", received: 33, sent: 28 },
  { day: "Sat", received: 47, sent: 35 },
  { day: "Sun", received: 40, sent: 31 },
];

const demoActivity = [
  { name: "Design studio", detail: "Outgoing · Demo record", amount: "− 240.00 USDC", icon: ArrowUpRight },
  { name: "Acme Payroll", detail: "Payroll · Demo record", amount: "− 1,840.00 USDC", icon: Users },
  { name: "Project North", detail: "Incoming · Demo record", amount: "+ 760.00 USDC", icon: ArrowDownLeft },
];

export function DashboardOverview({ name }: { name: string }) {
  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Workspace overview</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.05em] text-white">Welcome back, {name.split(" ")[0]}.</h1>
          <p className="mt-2 text-sm text-slate-400">Here&apos;s a preview of your PAYNIX workspace.</p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-amber-200/10 bg-amber-200/[0.045] px-3 py-1.5 text-[0.68rem] text-amber-100/75">
          <span className="size-1.5 rounded-full bg-amber-200/80" /> Preview data · not a real balance
        </div>
      </div>

      <div className="mt-7 grid gap-4 xl:grid-cols-[1.25fr_.75fr]">
        <section className="glass-panel relative overflow-hidden rounded-2xl p-6 md:p-7">
          <div className="pointer-events-none absolute -right-10 -top-20 size-60 rounded-full bg-violet-500/10 blur-[80px]" />
          <div className="relative flex items-start justify-between">
            <div>
              <p className="text-xs text-slate-400">Available balance <span className="ml-1 rounded bg-white/[0.05] px-1.5 py-0.5 text-[0.58rem] text-slate-500">DEMO</span></p>
              <p className="mt-4 font-mono text-4xl tracking-[-0.05em] text-white">$12,840<span className="text-2xl text-slate-400">.00</span></p>
              <p className="mt-2 text-xs text-slate-500">Illustrative value only · no wallet connected</p>
            </div>
            <div className="grid size-10 place-items-center rounded-xl border border-violet-200/10 bg-violet-200/[0.06] text-violet-200">
              <LockKeyhole size={18} />
            </div>
          </div>
          <div className="mt-9 flex flex-wrap gap-2">
            <Link className="button-primary !min-h-10 !px-3.5 !text-xs" href="/dashboard/payments"><CirclePlus size={14} /> Prepare payment</Link>
            <Link className="button-quiet !min-h-10 !px-3.5 !text-xs" href="/dashboard/payroll">View payroll <ArrowRight size={14} /></Link>
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-200">Workspace status</p>
            <span className="text-[0.62rem] uppercase tracking-[0.12em] text-slate-500">Phase 1</span>
          </div>
          <div className="mt-5 space-y-4">
            {[
              ["Account security", "Session protected", "text-cyan-200"],
              ["Wallet connection", "Not connected", "text-slate-400"],
              ["FHE settlement", "Planned", "text-violet-200"],
            ].map(([label, status, color]) => (
              <div className="flex items-center justify-between border-b soft-rule pb-3 last:border-0 last:pb-0" key={label}>
                <span className="text-xs text-slate-400">{label}</span>
                <span className={`text-xs ${color}`}>{status}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.25fr_.75fr]">
        <section className="glass-panel rounded-2xl p-5 md:p-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Activity preview</h2>
              <p className="mt-1 text-xs text-slate-500">Illustrative weekly totals · demo values</p>
            </div>
            <span className="font-mono text-[0.62rem] text-slate-500">USDC · DEMO</span>
          </div>
          <div className="mt-5 h-[220px]" role="img" aria-label="Illustrative demo chart of incoming and outgoing activity">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ left: -18, right: 3, top: 5, bottom: 0 }}>
                <defs>
                  <linearGradient id="receivedFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="sentFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.16} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(159,177,217,.09)" vertical={false} />
                <XAxis axisLine={false} dataKey="day" tick={{ fill: "#71809e", fontSize: 10 }} tickLine={false} />
                <YAxis axisLine={false} tick={{ fill: "#71809e", fontSize: 10 }} tickLine={false} />
                <Tooltip contentStyle={{ background: "#111827", border: "1px solid rgba(159,177,217,.16)", borderRadius: 9, fontSize: 11 }} />
                <Area dataKey="received" fill="url(#receivedFill)" stroke="#a78bfa" strokeWidth={1.8} type="monotone" />
                <Area dataKey="sent" fill="url(#sentFill)" stroke="#67e8f9" strokeWidth={1.5} type="monotone" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex gap-5 text-[0.68rem] text-slate-500">
            <span className="inline-flex items-center gap-2"><i className="size-1.5 rounded-full bg-violet-300" /> Received</span>
            <span className="inline-flex items-center gap-2"><i className="size-1.5 rounded-full bg-cyan-200" /> Sent</span>
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-5 md:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Recent activity</h2>
              <p className="mt-1 text-xs text-slate-500">Demo preview only</p>
            </div>
            <Link className="text-xs text-violet-200 hover:text-white" href="/dashboard/activity">View all</Link>
          </div>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {demoActivity.map(({ name: label, detail, amount, icon: Icon }) => (
              <div className="flex items-center gap-3 py-3.5" key={label}>
                <div className="grid size-9 shrink-0 place-items-center rounded-full border soft-rule bg-white/[0.025] text-slate-300"><Icon size={15} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-200">{label}</p>
                  <p className="mt-1 text-[0.63rem] text-slate-500">{detail}</p>
                </div>
                <p className="whitespace-nowrap font-mono text-[0.65rem] text-slate-300">{amount}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 border-t soft-rule pt-3 text-[0.65rem] leading-5 text-slate-500">Sample records for interface preview; these do not represent real transactions.</p>
        </section>
      </div>
    </div>
  );
}
