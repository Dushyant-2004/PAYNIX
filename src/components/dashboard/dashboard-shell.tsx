"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  Banknote,
  Bell,
  Check,
  ChevronDown,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  Users,
  Wallet,
  X,
} from "lucide-react";

const navigation = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/payments", label: "Payments", icon: ArrowLeftRight },
  { href: "/dashboard/payroll", label: "Payroll", icon: Banknote },
  { href: "/dashboard/employees", label: "Employees", icon: Users },
  { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
  { href: "/dashboard/activity", label: "Activity", icon: Activity },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

export function DashboardShell({
  user,
  children,
}: {
  user: { name: string; email: string; walletAddress?: string | null };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
      if (event.key === "Escape") {
        setWorkspaceOpen(false);
        setProfileOpen(false);
        setQuery("");
        searchRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const results = navigation.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const initial = user.name.slice(0, 1).toUpperCase();
  const walletAddress = user.walletAddress ?? "";
  const shortWallet = walletAddress ? `${walletAddress.slice(0, 6)}…${walletAddress.slice(-4)}` : "";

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
      setError("We couldn't reach PAYNIX. Try again.");
    }
  }

  function goToSearch(event: React.FormEvent) {
    event.preventDefault();
    const target = results[0];
    if (!target) return;
    setQuery("");
    searchRef.current?.blur();
    router.push(target.href);
  }

  return (
    <div className="min-h-screen bg-mist font-sans text-inktext antialiased">
      {mobileOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[258px] flex-col bg-forest text-white transition-[transform,width] duration-300 ease-out md:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "md:w-[78px]" : "md:w-[258px]"}`}
      >
        <div className={`flex items-center gap-2 px-4 pb-4 pt-5 ${collapsed ? "md:justify-center md:px-2" : "justify-between"}`}>
          <Link className={`flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-forest ${collapsed ? "md:hidden" : ""}`} href="/dashboard" aria-label="PAYNIX dashboard">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-leaf text-white">
              <Shield className="size-[18px]" strokeWidth={2.1} />
            </span>
            <span className="text-xl font-bold tracking-[0.02em]">PAYNIX</span>
          </Link>
          <Link className={`hidden size-9 shrink-0 place-items-center rounded-full bg-leaf text-white ${collapsed ? "md:grid" : ""}`} href="/dashboard" aria-label="PAYNIX dashboard">
            <Shield className="size-[18px]" strokeWidth={2.1} />
          </Link>
          <button
            aria-label="Close navigation"
            className="grid size-8 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white md:hidden"
            onClick={() => setMobileOpen(false)}
            type="button"
          >
            <X size={17} />
          </button>
          <button
            aria-label="Collapse sidebar"
            className={`hidden size-8 place-items-center rounded-lg text-white/55 transition-colors hover:bg-white/10 hover:text-white md:grid ${focusRing} ${collapsed ? "md:hidden" : ""}`}
            onClick={() => setCollapsed(true)}
            type="button"
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        {collapsed && (
          <button
            aria-label="Expand sidebar"
            className={`mx-auto mb-2 hidden size-8 place-items-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white md:grid ${focusRing}`}
            onClick={() => setCollapsed(false)}
            type="button"
          >
            <PanelLeftOpen size={16} />
          </button>
        )}

        {!collapsed && (
          <div className="mx-3 mb-4 flex items-center gap-3 rounded-xl border border-forest-line bg-forest-2 px-3 py-2.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-leaf/25 text-sm font-semibold text-white">{initial}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{user.name}</p>
              <p className="mt-0.5 truncate text-xs text-white/55">Personal account</p>
            </div>
            <ChevronDown className="size-3.5 shrink-0 text-white/45" aria-hidden="true" />
          </div>
        )}

        {!collapsed && (
          <p className="px-6 pb-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/40">Workspace</p>
        )}

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Dashboard navigation">
          {navigation.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-base transition-colors ${focusRing} ${collapsed ? "md:justify-center md:px-0" : ""} ${active ? "bg-leaf font-medium text-white shadow-[0_8px_18px_-12px_rgba(0,0,0,0.6)]" : "text-white/70 hover:bg-white/[0.07] hover:text-white"}`}
                href={href}
                key={href}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? label : undefined}
              >
                <Icon className={`size-[17px] shrink-0 ${active ? "text-white" : "text-white/60 group-hover:text-white"}`} strokeWidth={1.9} />
                {!collapsed && <span>{label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="px-3 pb-4 pt-2">
          <div
            className={`rounded-xl border border-forest-line bg-forest-2/70 p-4 ${collapsed ? "md:flex md:justify-center md:p-2.5" : ""}`}
            title={collapsed ? "Zama FHE · payroll integration requires deployment" : undefined}
          >
            {collapsed ? (
              <span className="grid size-8 place-items-center rounded-lg bg-white/10 text-white"><Shield className="size-4" aria-hidden="true" /></span>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-semibold text-white"><Shield className="size-4 text-leaf" aria-hidden="true" /> Zama FHE</p>
                <p className="mt-2 text-xs leading-5 text-white/60">Confidential compute layer for encrypted finance.</p>
                <p className="mt-2.5 flex items-start gap-2 text-xs leading-4 text-white/50">
                  <span aria-hidden="true" className="mt-1 size-1.5 shrink-0 rounded-full bg-leaf" />
                  Encrypted payroll is available after you deploy and configure the contract.
                </p>
                <Link className={`mt-3 flex h-9 items-center justify-center rounded-lg border border-white/15 text-sm font-medium text-white/85 transition-colors hover:border-white/30 hover:bg-white/5 ${focusRing}`} href="/dashboard/settings" onClick={() => setMobileOpen(false)}>
                  Account settings
                </Link>
              </>
            )}
          </div>
          {!collapsed && (
            <p className="mt-3 px-1 text-xs leading-4 text-white/30">MongoDB payroll records remain plaintext; FHE protects only the on-chain amounts.</p>
          )}
        </div>
      </aside>

      <div className={`min-h-screen transition-[margin] duration-300 ease-out ${collapsed ? "md:ml-[78px]" : "md:ml-[258px]"}`}>
        <header className="sticky top-0 z-30 flex h-[72px] items-center gap-3 border-b border-edge bg-surface px-4 md:px-8">
          <button
            aria-label="Open navigation"
            className={`grid size-9 shrink-0 place-items-center rounded-lg border border-edge text-mutedtext hover:bg-mist hover:text-inktext md:hidden ${focusRing}`}
            onClick={() => setMobileOpen(true)}
            type="button"
          >
            <Menu size={17} />
          </button>

          <div className="relative hidden shrink-0 sm:block">
            <button
              aria-haspopup="menu"
              aria-expanded={workspaceOpen}
              className={`flex h-10 items-center gap-2 rounded-lg border border-edge px-3 text-sm text-inktext transition-colors hover:bg-mist ${focusRing}`}
              onClick={() => { setWorkspaceOpen((open) => !open); setProfileOpen(false); }}
              type="button"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-leaf" />
              <span className="max-w-[128px] truncate font-medium">Personal workspace</span>
              <ChevronDown className={`size-3.5 text-mutedtext transition-transform ${workspaceOpen ? "rotate-180" : ""}`} />
            </button>
            {workspaceOpen && (
              <>
                <button aria-label="Close workspace menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setWorkspaceOpen(false)} tabIndex={-1} type="button" />
                <div className="dash-rise absolute left-0 top-[calc(100%+8px)] z-50 w-60 rounded-xl border border-edge bg-surface p-1.5 shadow-xl shadow-black/10" role="menu">
                  <p className="px-2.5 pb-1 pt-2 text-xs font-semibold uppercase tracking-[0.14em] text-mutedtext">Workspace</p>
                  <div className="flex items-center justify-between rounded-lg bg-leaf-soft px-2.5 py-2.5 text-sm font-medium text-leaf-dark">
                    <span className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-leaf" /> Personal workspace</span>
                    <Check className="size-3.5" aria-hidden="true" />
                  </div>
                  <p className="px-2.5 py-2.5 text-xs leading-4 text-mutedtext">Preview environment. Multiple workspaces are not available yet.</p>
                  <Link className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-inktext transition-colors hover:bg-mist ${focusRing}`} href="/dashboard/settings" onClick={() => setWorkspaceOpen(false)}>
                    <Settings className="size-3.5 text-mutedtext" aria-hidden="true" /> Account settings
                  </Link>
                </div>
              </>
            )}
          </div>

          <form className="relative min-w-0 flex-1 sm:max-w-md" onSubmit={goToSearch} role="search">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-mutedtext" aria-hidden="true" />
            <input
              ref={searchRef}
              aria-label="Search workspace"
              className="h-10 w-full rounded-full border border-edge bg-mist pl-9 pr-16 text-base text-inktext placeholder:text-mutedtext/75 transition-colors focus:border-leaf/50 focus:bg-surface focus:outline-none"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search..."
              type="search"
              value={query}
            />
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-edge bg-surface px-1.5 py-0.5 font-sans text-xs text-mutedtext sm:block">Ctrl K</kbd>
            {query.trim() && (
              <>
                <button aria-label="Close search results" className="fixed inset-0 z-40 cursor-default" onClick={() => setQuery("")} tabIndex={-1} type="button" />
                <div className="dash-rise absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-xl border border-edge bg-surface p-1.5 shadow-xl shadow-black/10">
                  {results.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-mutedtext">No pages match “{query.trim()}”.</p>
                  ) : (
                    results.map((item) => (
                      <Link
                        className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-inktext transition-colors hover:bg-mist ${focusRing}`}
                        href={item.href}
                        key={item.href}
                        onClick={() => setQuery("")}
                      >
                        <item.icon className="size-3.5 text-leaf-dark" aria-hidden="true" /> {item.label}
                      </Link>
                    ))
                  )}
                </div>
              </>
            )}
          </form>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span
              className="hidden items-center gap-2 rounded-full border border-edge bg-mist px-3 py-1.5 text-sm text-mutedtext lg:inline-flex"
              title={walletAddress || undefined}
            >
              <span className={`size-1.5 rounded-full ${walletAddress ? "bg-leaf" : "bg-olive"}`} aria-hidden="true" />
              {walletAddress ? (
                <>
                  <span className="sr-only">Wallet connected: </span>
                  <span className="font-mono text-inktext">{shortWallet}</span>
                </>
              ) : (
                "Wallet not connected"
              )}
            </span>
            <Link
              aria-label="Notifications and activity"
              className={`relative grid size-10 place-items-center rounded-full text-mutedtext transition-colors hover:bg-mist hover:text-inktext ${focusRing}`}
              href="/dashboard/activity"
            >
              <Bell className="size-[18px]" />
            </Link>

            <div className="relative">
              <button
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Open profile menu"
                className={`flex h-10 items-center gap-2 rounded-full pl-1 pr-2 transition-colors hover:bg-mist ${focusRing}`}
                onClick={() => { setProfileOpen((open) => !open); setWorkspaceOpen(false); }}
                type="button"
              >
                <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-leaf text-sm font-semibold text-white">{initial}</span>
                <span className="hidden max-w-[110px] truncate text-sm font-medium text-inktext lg:block">{user.name}</span>
                <ChevronDown className={`size-3.5 text-mutedtext transition-transform ${profileOpen ? "rotate-180" : ""}`} />
              </button>
              {profileOpen && (
                <>
                  <button aria-label="Close profile menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setProfileOpen(false)} tabIndex={-1} type="button" />
                  <div className="dash-rise absolute right-0 top-[calc(100%+8px)] z-50 w-64 rounded-xl border border-edge bg-surface p-1.5 shadow-xl shadow-black/10" role="menu">
                    <div className="border-b border-edge px-3 pb-3 pt-2.5">
                      <p className="truncate text-base font-semibold text-inktext">{user.name}</p>
                      <p className="mt-0.5 truncate text-sm text-mutedtext">{user.email}</p>
                    </div>
                    <Link className={`mt-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-inktext transition-colors hover:bg-mist ${focusRing}`} href="/" onClick={() => setProfileOpen(false)}>
                      <Home className="size-3.5 text-mutedtext" aria-hidden="true" /> Home Page
                    </Link>
                    <Link className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-inktext transition-colors hover:bg-mist ${focusRing}`} href="/dashboard/settings" onClick={() => setProfileOpen(false)}>
                      <Settings className="size-3.5 text-mutedtext" aria-hidden="true" /> Profile &amp; settings
                    </Link>
                    <button
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-inktext transition-colors hover:bg-mist ${focusRing}`}
                      onClick={() => void signOut()}
                      role="menuitem"
                      type="button"
                    >
                      <LogOut className="size-3.5 text-mutedtext" aria-hidden="true" /> Sign out
                    </button>
                    {error && <p className="px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="px-4 py-6 md:px-8 md:py-7">{children}</main>
      </div>
    </div>
  );
}
