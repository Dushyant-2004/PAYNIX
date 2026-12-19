"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  PAYROLL_FREQUENCIES,
  PAYROLL_FREQUENCY_LABELS,
  type PayrollFrequency,
} from "@/lib/payroll/constants";

export type WorkspaceSection =
  | "payments"
  | "payroll"
  | "employees"
  | "wallet"
  | "activity"
  | "settings";

type WorkspaceRow = {
  id: string;
  name?: string;
  email?: string;
  receiver?: string;
  amount?: string;
  tokenSymbol?: string;
  description?: string;
  status?: string;
  role?: string;
  salaryAmount?: string;
  salaryFrequency?: PayrollFrequency;
  currency?: string;
  walletAddress?: string;
  totalAmount?: string;
  employeeCount?: number;
  createdAt?: string;
  reference?: string;
};

type EmployeeDraft = {
  name: string;
  email: string;
  walletAddress: string;
  salaryAmount: string;
  salaryFrequency: PayrollFrequency;
  role: string;
};

function emptyEmployee(): EmployeeDraft {
  return {
    name: "",
    email: "",
    walletAddress: "",
    salaryAmount: "",
    salaryFrequency: "monthly",
    role: "",
  };
}

function isPayrollFrequency(value: unknown): value is PayrollFrequency {
  return (
    typeof value === "string" &&
    (PAYROLL_FREQUENCIES as readonly string[]).includes(value)
  );
}

export type WalletDetails = {
  address: string;
  provider: string;
  chainId: number;
  verifiedAt: string;
};

const sectionTitles: Record<WorkspaceSection, { title: string; subtitle: string }> = {
  payments: { title: "Payments", subtitle: "Prepare payment records. No blockchain transfer is executed." },
  payroll: { title: "Payroll", subtitle: "Create a draft from employee salary records. No payroll is sent." },
  employees: { title: "Employees", subtitle: "Manage employee records and gross salary per pay period." },
  wallet: { title: "Wallet", subtitle: "Verified wallet details for your account." },
  activity: { title: "Activity", subtitle: "Review records created in your PAYNIX account." },
  settings: { title: "Settings", subtitle: "Manage your profile and account information." },
};

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-ink px-3.5 text-base text-paper placeholder:text-ash/60 transition-colors focus:border-lime/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-lime/40";
const limeButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-lime px-4 text-base font-medium text-ink transition-colors hover:bg-lime/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime focus-visible:ring-offset-2 focus-visible:ring-offset-ink-2 disabled:cursor-not-allowed disabled:opacity-60";
const quietButton =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line px-4 text-base text-paper/85 transition-colors hover:border-ash/40 hover:text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime focus-visible:ring-offset-2 focus-visible:ring-offset-ink-2";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseRows(value: unknown): WorkspaceRow[] {
  if (!isRecord(value) || !Array.isArray(value.items)) return [];
  return value.items.flatMap((item): WorkspaceRow[] => {
    if (!isRecord(item) || typeof item.id !== "string") return [];
    return [{
      id: item.id,
      ...(typeof item.name === "string" ? { name: item.name } : {}),
      ...(typeof item.email === "string" ? { email: item.email } : {}),
      ...(typeof item.receiver === "string" ? { receiver: item.receiver } : {}),
      ...(typeof item.amount === "string" ? { amount: item.amount } : {}),
      ...(typeof item.tokenSymbol === "string" ? { tokenSymbol: item.tokenSymbol } : {}),
      ...(typeof item.description === "string" ? { description: item.description } : {}),
      ...(typeof item.status === "string" ? { status: item.status } : {}),
      ...(typeof item.role === "string" ? { role: item.role } : {}),
      ...(typeof item.salaryAmount === "string" ? { salaryAmount: item.salaryAmount } : {}),
      ...(isPayrollFrequency(item.salaryFrequency) ? { salaryFrequency: item.salaryFrequency } : {}),
      ...(typeof item.currency === "string" ? { currency: item.currency } : {}),
      ...(typeof item.walletAddress === "string" ? { walletAddress: item.walletAddress } : {}),
      ...(typeof item.totalAmount === "string" ? { totalAmount: item.totalAmount } : {}),
      ...(typeof item.employeeCount === "number" ? { employeeCount: item.employeeCount } : {}),
      ...(typeof item.createdAt === "string" ? { createdAt: item.createdAt } : {}),
      ...(typeof item.reference === "string" ? { reference: item.reference } : {}),
    }];
  });
}

function errorText(value: unknown, fallback: string) {
  if (
    isRecord(value) &&
    isRecord(value.error) &&
    typeof value.error.message === "string"
  ) {
    return value.error.message;
  }
  return fallback;
}

export function DataWorkspace({
  section,
  wallet,
}: {
  section: WorkspaceSection;
  wallet?: WalletDetails;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<WorkspaceRow[]>([]);
  const [employees, setEmployees] = useState<WorkspaceRow[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [payment, setPayment] = useState({ receiver: "", amount: "", tokenSymbol: "USDC", description: "" });
  const [employee, setEmployee] = useState<EmployeeDraft>(emptyEmployee);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(section !== "wallet");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadWorkspace = useCallback(async () => {
    if (section === "wallet") return;
    try {
      if (section === "settings") {
        const response = await fetch("/api/settings", { cache: "no-store" });
        const body: unknown = await response.json();
        if (!response.ok) throw new Error(errorText(body, "Unable to load account settings."));
        if (isRecord(body) && isRecord(body.settings) && typeof body.settings.name === "string") {
          setName(body.settings.name);
        }
        return;
      }

      const endpoint = section === "activity" ? "payments" : section;
      const response = await fetch(`/api/${endpoint}?limit=50`, { cache: "no-store" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorText(body, "Unable to load records."));
      setRows(parseRows(body));

      if (section === "payroll") {
        const employeeResponse = await fetch("/api/employees?limit=100", { cache: "no-store" });
        const employeeBody: unknown = await employeeResponse.json();
        if (!employeeResponse.ok) throw new Error(errorText(employeeBody, "Unable to load employees."));
        setEmployees(parseRows(employeeBody));
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load records.");
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);

  async function sendJson(url: string, method: "POST" | "PATCH" | "DELETE", payload?: unknown) {
    const response = await fetch(url, {
      method,
      headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const body: unknown = response.status === 204 ? {} : await response.json();
    if (!response.ok) throw new Error(errorText(body, "The request could not be completed."));
    return body;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      if (section === "payments") {
        const body = await sendJson("/api/payments", "POST", payment);
        setPayment({ receiver: "", amount: "", tokenSymbol: "USDC", description: "" });
        setNotice(isRecord(body) && typeof body.notice === "string" ? body.notice : "Payment record created.");
      } else if (section === "employees") {
        await sendJson(editingId ? `/api/employees/${editingId}` : "/api/employees", editingId ? "PATCH" : "POST", employee);
        setEmployee(emptyEmployee());
        setEditingId("");
        setNotice(editingId ? "Employee updated." : "Employee added.");
      } else if (section === "payroll") {
        if (selectedEmployeeIds.length === 0) throw new Error("Select at least one employee.");
        const body = await sendJson("/api/payroll", "POST", { employeeIds: selectedEmployeeIds });
        setSelectedEmployeeIds([]);
        setNotice(isRecord(body) && typeof body.notice === "string" ? body.notice : "Payroll draft created.");
      } else if (section === "settings") {
        await sendJson("/api/settings", "PATCH", { name });
        setNotice("Profile updated.");
        router.refresh();
      }
      await loadWorkspace();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The request could not be completed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function removeEmployee(id: string) {
    setError("");
    setNotice("");
    try {
      await sendJson(`/api/employees/${id}`, "DELETE");
      setNotice("Employee removed.");
      await loadWorkspace();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Employee could not be removed.");
    }
  }

  function startEditing(row: WorkspaceRow) {
    setEditingId(row.id);
    setEmployee({
      name: row.name ?? "",
      email: row.email ?? "",
      walletAddress: row.walletAddress ?? "",
      salaryAmount: row.salaryAmount ?? "",
      salaryFrequency: row.salaryFrequency ?? "monthly",
      role: row.role ?? "",
    });
  }

  const filteredRows = rows.filter((row) =>
    [row.name, row.email, row.receiver, row.description, row.reference, row.status]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const sectionInfo = sectionTitles[section];

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-olive">PAYNIX workspace</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] text-paper md:text-5xl">{sectionInfo.title}</h1>
          <p className="mt-3 max-w-2xl text-base leading-6 text-ash">{sectionInfo.subtitle}</p>
        </div>
        {section !== "wallet" && section !== "settings" && (
          <label className="relative block w-full sm:max-w-[280px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ash" size={15} aria-hidden="true" />
            <input aria-label="Search records" className={`${inputClass} pl-9`} onChange={(event) => setSearch(event.target.value)} placeholder="Search records…" value={search} />
          </label>
        )}
      </div>

      {section === "wallet" ? (
        <section className="dash-rise mt-7 max-w-3xl rounded-3xl border border-line bg-ink-2 p-7 md:p-9">
          <div className="grid size-12 place-items-center rounded-2xl border border-line bg-ink text-lime">
            <ArrowUpRight size={21} aria-hidden="true" />
          </div>
          <h2 className="mt-6 text-3xl font-semibold tracking-[-0.03em] text-paper">Verified wallet</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-ash">
            Wallet ownership is verified for this account. PAYNIX stores only your public address and verification details; it never holds your keys or sends transactions.
          </p>
          {wallet?.address ? (
            <dl className="mt-6 grid gap-4 rounded-2xl border border-line bg-ink p-4 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Address</dt>
                <dd className="mt-1.5 break-all font-mono text-paper">{wallet.address}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Provider</dt>
                <dd className="mt-1.5 text-paper">{wallet.provider}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Network</dt>
                <dd className="mt-1.5 text-paper">BNB Smart Chain Testnet · {wallet.chainId}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Verification</dt>
                <dd className="mt-1.5 flex items-center gap-1.5 text-paper">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-lime" />
                  Signature verified{wallet.verifiedAt ? ` · ${wallet.verifiedAt}` : ""}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-6 rounded-2xl border border-line bg-ink p-4 text-sm leading-5 text-ash">
              No verified wallet is linked to this account.
            </p>
          )}
          <div className="mt-6 rounded-2xl border border-line bg-ink p-4 text-sm leading-5 text-ash">
            <span className="mr-2 inline-block size-1.5 rounded-full bg-olive align-middle" aria-hidden="true" />
            MongoDB records are not encrypted with FHE. Avoid entering sensitive financial information.
          </div>
        </section>
      ) : (
        <div className={`mt-7 grid gap-4 ${["payments", "employees", "payroll", "settings"].includes(section) ? "xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)]" : ""}`}>
          <section className="dash-rise min-w-0 rounded-3xl border border-line bg-ink-2 p-5 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-medium text-paper">
                  {section === "activity" ? "Recent payment records" : section === "employees" ? "Team members" : section === "payroll" ? "Payroll records" : section === "settings" ? "Account profile" : "Payment records"}
                </h2>
                <p className="mt-1 text-sm text-ash">{section === "settings" ? "Only your display name is editable." : "Records shown are scoped to your account."}</p>
              </div>
              {section !== "settings" && <span className="shrink-0 rounded-full border border-line px-2.5 py-1 text-xs text-ash">{rows.length} records</span>}
            </div>

            {section === "settings" ? (
              <form className="mt-6 max-w-lg space-y-4" onSubmit={handleSubmit}>
                <label className="block">
                  <span className="mb-2 block text-base text-ash">Display name</span>
                  <input className={inputClass} maxLength={80} minLength={2} onChange={(event) => setName(event.target.value)} required value={name} />
                </label>
                <p className="text-sm leading-5 text-ash">Email, password, and security settings are not editable here.</p>
                <button className={limeButton} disabled={submitting} type="submit">{submitting ? "Saving…" : "Save profile"} <Check size={15} aria-hidden="true" /></button>
              </form>
            ) : loading ? (
              <p className="py-12 text-center text-base text-ash">Loading records…</p>
            ) : error && rows.length === 0 ? (
              <p className="py-12 text-center text-base text-danger" role="alert">{error}</p>
            ) : filteredRows.length === 0 ? (
              <div className="py-12 text-center">
                <div className="mx-auto grid size-11 place-items-center rounded-full border border-line bg-ink text-ash"><Search size={17} aria-hidden="true" /></div>
                <p className="mt-4 text-base text-paper">{search ? "No records match that search." : "Nothing here yet."}</p>
                <p className="mt-1 text-sm text-ash">{search ? "Try another name or term." : "New records will appear here."}</p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-line">
                {filteredRows.map((row) => (
                  <div className="flex flex-wrap items-center gap-3 py-4" key={row.id}>
                    <div className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-ink text-olive">
                      {section === "employees" ? <span className="text-sm font-medium text-paper">{row.name?.slice(0, 1)}</span> : row.status === "incoming" ? <ArrowDownLeft size={15} aria-hidden="true" /> : <ArrowUpRight size={15} aria-hidden="true" />}
                    </div>
                    <div className="min-w-[140px] flex-1">
                      <p className="truncate text-base font-medium text-paper">{row.name ?? row.receiver ?? (row.totalAmount ? `${row.employeeCount ?? 0} employees` : "Record")}</p>
                      <p className="mt-1 truncate text-sm text-ash">
                        {section === "employees" ? `${row.role ?? "Employee"} · ${row.email ?? ""}` : row.description || row.status || (row.createdAt ? new Date(row.createdAt).toLocaleDateString() : "Record")}
                      </p>
                    </div>
                    <div className="text-right">
                      {section === "employees" ? (
                        <>
                          <p className="font-mono text-base text-paper">
                            {row.salaryAmount ? `${row.salaryAmount} ${row.currency ?? "USD"}` : "—"}
                          </p>
                          <p className="mt-1 text-xs text-ash">
                            {PAYROLL_FREQUENCY_LABELS[row.salaryFrequency ?? "monthly"]} · gross per pay period
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-mono text-base text-paper">{row.totalAmount ? `${row.totalAmount} USD` : row.amount ? `${row.amount} ${row.tokenSymbol ?? ""}` : ""}</p>
                          {row.status && <p className="mt-1 text-xs capitalize text-ash">{row.status}</p>}
                        </>
                      )}
                    </div>
                    {section === "employees" && (
                      <div className="flex gap-1">
                        <button aria-label={`Edit ${row.name ?? "employee"}`} className="grid size-8 place-items-center rounded-lg text-ash transition-colors hover:bg-ink hover:text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime" onClick={() => startEditing(row)} type="button"><Pencil size={14} aria-hidden="true" /></button>
                        <button aria-label={`Remove ${row.name ?? "employee"}`} className="grid size-8 place-items-center rounded-lg text-ash transition-colors hover:bg-ink hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime" onClick={() => void removeEmployee(row.id)} type="button"><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {["payments", "employees", "payroll"].includes(section) && (
            <section className="dash-rise dash-rise-delay-1 h-fit rounded-3xl border border-line bg-ink-2 p-5 md:p-6">
              <div className="mb-5">
                <h2 className="text-lg font-medium text-paper">{section === "payments" ? "Prepare a payment record" : section === "employees" ? editingId ? "Update employee" : "Add an employee" : "Create payroll draft"}</h2>
                <p className="mt-1 text-sm leading-5 text-ash">
                  {section === "payments" ? "This saves a database record only; it does not send funds." : section === "employees" ? "Enter the minimum details needed for this record." : "The total is calculated from employee salary records."}
                </p>
              </div>
              <form className="space-y-3.5" onSubmit={handleSubmit}>
                {section === "payments" && (
                  <>
                    <label className="block text-sm text-ash">Recipient<input className={`${inputClass} mt-2`} maxLength={128} minLength={2} onChange={(event) => setPayment({ ...payment, receiver: event.target.value })} required value={payment.receiver} /></label>
                    <div className="grid grid-cols-[1fr_100px] gap-3">
                      <label className="block text-sm text-ash">Amount<input className={`${inputClass} mt-2`} inputMode="decimal" onChange={(event) => setPayment({ ...payment, amount: event.target.value })} required value={payment.amount} /></label>
                      <label className="block text-sm text-ash">Token<input className={`${inputClass} mt-2 uppercase`} maxLength={12} onChange={(event) => setPayment({ ...payment, tokenSymbol: event.target.value.toUpperCase() })} required value={payment.tokenSymbol} /></label>
                    </div>
                    <label className="block text-sm text-ash">Description <span className="text-ash/60">(optional)</span><input className={`${inputClass} mt-2`} maxLength={300} onChange={(event) => setPayment({ ...payment, description: event.target.value })} value={payment.description} /></label>
                  </>
                )}
                {section === "employees" && (
                  <>
                    <label className="block text-sm text-ash">Full name<input className={`${inputClass} mt-2`} maxLength={80} minLength={2} onChange={(event) => setEmployee({ ...employee, name: event.target.value })} required value={employee.name} /></label>
                    <label className="block text-sm text-ash">Email<input className={`${inputClass} mt-2`} maxLength={254} onChange={(event) => setEmployee({ ...employee, email: event.target.value })} required type="email" value={employee.email} /></label>
                    <label className="block text-sm text-ash">Role<input className={`${inputClass} mt-2`} maxLength={80} minLength={2} onChange={(event) => setEmployee({ ...employee, role: event.target.value })} required value={employee.role} /></label>
                    <label className="block text-sm text-ash">
                      Salary frequency
                      <select className={`${inputClass} mt-2`} onChange={(event) => setEmployee({ ...employee, salaryFrequency: event.target.value as PayrollFrequency })} required value={employee.salaryFrequency}>
                        {PAYROLL_FREQUENCIES.map((frequency) => (
                          <option key={frequency} value={frequency}>{PAYROLL_FREQUENCY_LABELS[frequency]}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm text-ash">
                      Gross salary per pay period <span className="text-ash/60">(USD)</span>
                      <input className={`${inputClass} mt-2`} inputMode="decimal" onChange={(event) => setEmployee({ ...employee, salaryAmount: event.target.value })} placeholder="0.00" required value={employee.salaryAmount} />
                    </label>
                    <label className="block text-sm text-ash">Wallet address <span className="text-ash/60">(optional)</span><input className={`${inputClass} mt-2`} maxLength={128} onChange={(event) => setEmployee({ ...employee, walletAddress: event.target.value })} value={employee.walletAddress} /></label>
                  </>
                )}
                {section === "payroll" && (
                  <fieldset className="max-h-64 space-y-2 overflow-auto rounded-xl border border-line p-3">
                    <legend className="px-1 text-sm text-ash">Select employees</legend>
                    {employees.length === 0 ? (
                      <p className="py-3 text-sm text-ash">Add employees before creating payroll.</p>
                    ) : employees.map((item) => (
                      <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm text-paper/85" key={item.id}>
                        <span className="flex items-center gap-2"><input className="accent-lime" checked={selectedEmployeeIds.includes(item.id)} onChange={(event) => setSelectedEmployeeIds(event.target.checked ? [...selectedEmployeeIds, item.id] : selectedEmployeeIds.filter((id) => id !== item.id))} type="checkbox" />{item.name} <span className="text-ash">{item.role}</span></span>
                        <span className="font-mono text-ash">{item.salaryAmount} USD</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {error && <p className="text-sm leading-5 text-danger" role="alert">{error}</p>}
                {notice && <p className="rounded-xl border border-line bg-ink px-3 py-2.5 text-sm leading-5 text-paper/85" role="status">{notice}</p>}
                <button className={`${limeButton} w-full`} disabled={submitting} type="submit">
                  <Plus size={15} aria-hidden="true" /> {submitting ? "Saving…" : section === "payments" ? "Create record" : section === "employees" ? editingId ? "Save changes" : "Add employee" : "Create draft"}
                </button>
                {section === "employees" && editingId && <button className={`${quietButton} w-full`} onClick={() => { setEditingId(""); setEmployee(emptyEmployee()); }} type="button">Cancel edit</button>}
              </form>
            </section>
          )}

          {error && (rows.length > 0 || section === "settings") && <p className="text-sm text-danger" role="alert">{error}</p>}
          {notice && section === "settings" && <p className="text-sm text-paper/85" role="status">{notice}</p>}
        </div>
      )}
    </div>
  );
}
