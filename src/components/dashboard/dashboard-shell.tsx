"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  CircleDollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";

const navigation = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/payments", label: "Payments", icon: CircleDollarSign },
  { href: "/dashboard/payroll", label: "Payroll", icon: Wallet },
  { href: "/dashboard/employees", label: "Employees", icon: Users },
  { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
  { href: "/dashboard/activity", label: "Activity", icon: Activity },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function DashboardShell({
  user,
  children,
}: {
  user: { name: string; email: string };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setError("Sign out could not be completed. Try again.");
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setError("We couldn’t reach PAYNIX. Try again.");
    }
  }

  return (
    <div className="min-h-screen md:flex">
      {menuOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/70 md:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r soft-rule bg-[#0b1020] px-4 py-5 transition-transform md:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between px-2">
          <Link href="/dashboard" aria-label="PAYNIX dashboard"><BrandMark /></Link>
          <button aria-label="Close navigation" className="grid size-9 place-items-center text-slate-400 md:hidden" onClick={() => setMenuOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="mt-9 px-3 text-[0.62rem] font-semibold tracking-[0.16em] text-slate-600">WORKSPACE</div>
        <nav className="mt-3 space-y-1" aria-label="Dashboard navigation">
          {navigation.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
            return (
              <Link
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.82rem] transition ${active ? "border border-violet-200/10 bg-violet-300/[0.09] text-violet-100" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}
                href={href}
                key={href}
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={16} strokeWidth={1.8} /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto">
          <div className="rounded-xl border border-cyan-200/10 bg-cyan-100/[0.035] p-3.5">
            <div className="flex items-center gap-2 text-xs font-medium text-cyan-100/85">
              <span className="size-1.5 rounded-full bg-cyan-300" /> Preview environment
            </div>
            <p className="mt-2 text-[0.68rem] leading-5 text-slate-500">Blockchain settlement and FHE encryption are not enabled.</p>
          </div>
          <div className="mt-4 flex items-center gap-3 border-t soft-rule px-2 pt-4">
            <div className="grid size-9 shrink-0 place-items-center rounded-full border border-violet-200/15 bg-violet-300/[0.08] text-xs font-semibold text-violet-100">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-200">{user.name}</p>
              <p className="truncate text-[0.66rem] text-slate-500">{user.email}</p>
            </div>
            <button aria-label="Sign out" className="text-slate-500 hover:text-white" onClick={signOut}>
              <LogOut size={16} />
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-rose-300" role="alert">{error}</p>}
        </div>
      </aside>

      <div className="min-w-0 flex-1 md:ml-[248px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b soft-rule bg-[#090d19]/90 px-5 backdrop-blur-xl md:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Open navigation" className="grid size-9 place-items-center rounded-lg border soft-rule text-slate-300 md:hidden" onClick={() => setMenuOpen(true)}>
              <Menu size={18} />
            </button>
            <span className="hidden text-xs text-slate-500 sm:inline">Workspace <span className="px-1.5 text-slate-700">/</span> {navigation.find((item) => item.href === pathname)?.label ?? "Overview"}</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden items-center gap-2 text-[0.68rem] text-slate-500 sm:inline-flex">
              <span className="size-1.5 rounded-full bg-slate-500" /> No network connected
            </span>
            <Link aria-label="Activity and notifications" className="grid size-9 place-items-center rounded-lg border soft-rule text-slate-400 hover:text-white" href="/dashboard/activity">
              <Bell size={16} />
            </Link>
            <span className="hidden h-5 border-l soft-rule sm:block" />
            <span className="hidden max-w-[130px] truncate text-xs text-slate-300 sm:block">{user.name}</span>
            <Link className="inline-flex items-center gap-1 text-[0.68rem] text-violet-200 sm:hidden" href="/dashboard/settings">
              Account <ArrowUpRight size={12} />
            </Link>
          </div>
        </header>
        <main className="px-5 py-7 md:px-8 md:py-9">{children}</main>
      </div>
    </div>
  );
}
