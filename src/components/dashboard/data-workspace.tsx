"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Pencil, Plus, Search, Trash2 } from "lucide-react";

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
  role: string;
};

const sectionTitles: Record<WorkspaceSection, { title: string; subtitle: string }> = {
  payments: { title: "Payments", subtitle: "Prepare payment records. No blockchain transfer is executed." },
  payroll: { title: "Payroll", subtitle: "Create a draft from employee salary records. No payroll is sent." },
  employees: { title: "Employees", subtitle: "Manage employee records for your account." },
  wallet: { title: "Wallet", subtitle: "Wallet connectivity is not available in Phase 1." },
  activity: { title: "Activity", subtitle: "Review records created in your PAYNIX account." },
  settings: { title: "Settings", subtitle: "Manage your profile and account information." },
};

const inputClass =
  "w-full rounded-lg border soft-rule bg-[#0b1020] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600";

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

export function DataWorkspace({ section }: { section: WorkspaceSection }) {
  const [rows, setRows] = useState<WorkspaceRow[]>([]);
  const [employees, setEmployees] = useState<WorkspaceRow[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [payment, setPayment] = useState({ receiver: "", amount: "", tokenSymbol: "USDC", description: "" });
  const [employee, setEmployee] = useState<EmployeeDraft>({
    name: "",
    email: "",
    walletAddress: "",
    salaryAmount: "",
    role: "",
  });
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
        setEmployee({ name: "", email: "", walletAddress: "", salaryAmount: "", role: "" });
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
          <p className="eyebrow">PAYNIX workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.05em] text-white">{sectionInfo.title}</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">{sectionInfo.subtitle}</p>
        </div>
        {section !== "wallet" && section !== "settings" && (
          <label className="relative block w-full sm:max-w-[250px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={15} />
            <input aria-label="Search records" className={`${inputClass} pl-9`} onChange={(event) => setSearch(event.target.value)} placeholder="Search records…" value={search} />
          </label>
        )}
      </div>

      {section === "wallet" ? (
        <section className="glass-panel mt-7 max-w-3xl rounded-2xl p-7 md:p-9">
          <div className="grid size-12 place-items-center rounded-xl border border-cyan-200/10 bg-cyan-100/[0.04] text-cyan-100">
            <ArrowUpRight size={21} />
          </div>
          <h2 className="mt-6 text-xl font-semibold text-white">Wallet connection is planned</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
            No wallet provider is connected in this release. PAYNIX will never ask you to paste a seed phrase or private key. Token balances and network details are not available yet.
          </p>
          <div className="mt-6 rounded-lg border border-amber-200/10 bg-amber-100/[0.035] p-4 text-xs leading-5 text-amber-100/70">
            MongoDB records are not encrypted with FHE. Avoid entering sensitive financial or wallet information.
          </div>
        </section>
      ) : (
        <div className={`mt-7 grid gap-4 ${["payments", "employees", "payroll", "settings"].includes(section) ? "xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)]" : ""}`}>
          <section className="glass-panel min-w-0 rounded-2xl p-5 md:p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {section === "activity" ? "Recent payment records" : section === "employees" ? "Team members" : section === "payroll" ? "Payroll records" : section === "settings" ? "Account profile" : "Payment records"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">{section === "settings" ? "Only your display name is editable." : "Records shown are scoped to your account."}</p>
              </div>
              {section !== "settings" && <span className="rounded-full border soft-rule px-2.5 py-1 text-[0.62rem] text-slate-500">{rows.length} records</span>}
            </div>

            {section === "settings" ? (
              <form className="mt-6 max-w-lg space-y-4" onSubmit={handleSubmit}>
                <label className="block">
                  <span className="mb-2 block text-xs text-slate-400">Display name</span>
                  <input className={inputClass} maxLength={80} minLength={2} onChange={(event) => setName(event.target.value)} required value={name} />
                </label>
                <p className="text-xs text-slate-500">Email, password, and security settings are not editable here.</p>
                <button className="button-primary !min-h-10 !text-xs" disabled={submitting} type="submit">{submitting ? "Saving…" : "Save profile"} <Check size={14} /></button>
              </form>
            ) : loading ? (
              <p className="py-12 text-center text-sm text-slate-500">Loading records…</p>
            ) : error && rows.length === 0 ? (
              <p className="py-12 text-center text-sm text-rose-200" role="alert">{error}</p>
            ) : filteredRows.length === 0 ? (
              <div className="py-12 text-center">
                <div className="mx-auto grid size-11 place-items-center rounded-full border soft-rule bg-white/[0.025] text-slate-500"><Search size={17} /></div>
                <p className="mt-4 text-sm text-slate-300">{search ? "No records match that search." : "Nothing here yet."}</p>
                <p className="mt-1 text-xs text-slate-500">{search ? "Try another name or term." : "New records will appear here."}</p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-white/[0.06]">
                {filteredRows.map((row) => (
                  <div className="flex flex-wrap items-center gap-3 py-4" key={row.id}>
                    <div className="grid size-9 shrink-0 place-items-center rounded-full border soft-rule bg-white/[0.025] text-slate-300">
                      {section === "employees" ? <span className="text-xs font-medium">{row.name?.slice(0, 1)}</span> : row.status === "incoming" ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                    </div>
                    <div className="min-w-[140px] flex-1">
                      <p className="truncate text-xs font-medium text-slate-200">{row.name ?? row.receiver ?? (row.totalAmount ? `${row.employeeCount ?? 0} employees` : "Record")}</p>
                      <p className="mt-1 truncate text-[0.65rem] text-slate-500">
                        {section === "employees" ? `${row.role ?? "Employee"} · ${row.email ?? ""}` : row.description || row.status || (row.createdAt ? new Date(row.createdAt).toLocaleDateString() : "Record")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-xs text-slate-200">{row.salaryAmount ? `${row.salaryAmount} USD` : row.totalAmount ? `${row.totalAmount} USD` : row.amount ? `${row.amount} ${row.tokenSymbol ?? ""}` : ""}</p>
                      {row.status && <p className="mt-1 text-[0.62rem] capitalize text-slate-500">{row.status}</p>}
                    </div>
                    {section === "employees" && (
                      <div className="flex gap-1">
                        <button aria-label={`Edit ${row.name ?? "employee"}`} className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-white/[0.05] hover:text-white" onClick={() => startEditing(row)} type="button"><Pencil size={14} /></button>
                        <button aria-label={`Remove ${row.name ?? "employee"}`} className="grid size-8 place-items-center rounded-md text-slate-500 hover:bg-rose-300/[0.08] hover:text-rose-200" onClick={() => void removeEmployee(row.id)} type="button"><Trash2 size={14} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {["payments", "employees", "payroll"].includes(section) && (
            <section className="glass-panel h-fit rounded-2xl p-5 md:p-6">
              <div className="mb-5">
                <h2 className="text-sm font-semibold text-slate-100">{section === "payments" ? "Prepare a payment record" : section === "employees" ? editingId ? "Update employee" : "Add an employee" : "Create payroll draft"}</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  {section === "payments" ? "This saves a database record only; it does not send funds." : section === "employees" ? "Enter the minimum details needed for this record." : "The total is calculated from employee salary records."}
                </p>
              </div>
              <form className="space-y-3.5" onSubmit={handleSubmit}>
                {section === "payments" && (
                  <>
                    <label className="block text-xs text-slate-400">Recipient<input className={`${inputClass} mt-2`} maxLength={128} minLength={2} onChange={(event) => setPayment({ ...payment, receiver: event.target.value })} required value={payment.receiver} /></label>
                    <div className="grid grid-cols-[1fr_100px] gap-3">
                      <label className="block text-xs text-slate-400">Amount<input className={`${inputClass} mt-2`} inputMode="decimal" onChange={(event) => setPayment({ ...payment, amount: event.target.value })} required value={payment.amount} /></label>
                      <label className="block text-xs text-slate-400">Token<input className={`${inputClass} mt-2 uppercase`} maxLength={12} onChange={(event) => setPayment({ ...payment, tokenSymbol: event.target.value.toUpperCase() })} required value={payment.tokenSymbol} /></label>
                    </div>
                    <label className="block text-xs text-slate-400">Description <span className="text-slate-600">(optional)</span><input className={`${inputClass} mt-2`} maxLength={300} onChange={(event) => setPayment({ ...payment, description: event.target.value })} value={payment.description} /></label>
                  </>
                )}
                {section === "employees" && (
                  <>
                    <label className="block text-xs text-slate-400">Full name<input className={`${inputClass} mt-2`} maxLength={80} minLength={2} onChange={(event) => setEmployee({ ...employee, name: event.target.value })} required value={employee.name} /></label>
                    <label className="block text-xs text-slate-400">Email<input className={`${inputClass} mt-2`} maxLength={254} onChange={(event) => setEmployee({ ...employee, email: event.target.value })} required type="email" value={employee.email} /></label>
                    <label className="block text-xs text-slate-400">Role<input className={`${inputClass} mt-2`} maxLength={80} minLength={2} onChange={(event) => setEmployee({ ...employee, role: event.target.value })} required value={employee.role} /></label>
                    <label className="block text-xs text-slate-400">Salary amount<input className={`${inputClass} mt-2`} inputMode="decimal" onChange={(event) => setEmployee({ ...employee, salaryAmount: event.target.value })} required value={employee.salaryAmount} /></label>
                    <label className="block text-xs text-slate-400">Wallet address <span className="text-slate-600">(optional)</span><input className={`${inputClass} mt-2`} maxLength={128} onChange={(event) => setEmployee({ ...employee, walletAddress: event.target.value })} value={employee.walletAddress} /></label>
                  </>
                )}
                {section === "payroll" && (
                  <fieldset className="max-h-64 space-y-2 overflow-auto rounded-lg border soft-rule p-3">
                    <legend className="px-1 text-xs text-slate-400">Select employees</legend>
                    {employees.length === 0 ? (
                      <p className="py-3 text-xs text-slate-500">Add employees before creating payroll.</p>
                    ) : employees.map((item) => (
                      <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-xs text-slate-300" key={item.id}>
                        <span className="flex items-center gap-2"><input checked={selectedEmployeeIds.includes(item.id)} onChange={(event) => setSelectedEmployeeIds(event.target.checked ? [...selectedEmployeeIds, item.id] : selectedEmployeeIds.filter((id) => id !== item.id))} type="checkbox" />{item.name} <span className="text-slate-600">{item.role}</span></span>
                        <span className="font-mono text-slate-400">{item.salaryAmount} USD</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {error && <p className="text-xs text-rose-200" role="alert">{error}</p>}
                {notice && <p className="rounded-lg border border-cyan-200/10 bg-cyan-100/[0.04] px-3 py-2.5 text-xs leading-5 text-cyan-100/80" role="status">{notice}</p>}
                <button className="button-primary w-full !min-h-10 !text-xs" disabled={submitting} type="submit">
                  <Plus size={14} /> {submitting ? "Saving…" : section === "payments" ? "Create record" : section === "employees" ? editingId ? "Save changes" : "Add employee" : "Create draft"}
                </button>
                {section === "employees" && editingId && <button className="button-quiet w-full !min-h-9 !text-xs" onClick={() => { setEditingId(""); setEmployee({ name: "", email: "", walletAddress: "", salaryAmount: "", role: "" }); }} type="button">Cancel edit</button>}
              </form>
            </section>
          )}

          {error && rows.length > 0 && <p className="text-xs text-rose-200" role="alert">{error}</p>}
          {notice && section === "settings" && <p className="text-xs text-cyan-100" role="status">{notice}</p>}
        </div>
      )}
    </div>
  );
}
