"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Eye, FileText, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { getAddress, isAddress, type Address, type Hex } from "viem";
import {
  PAYROLL_FREQUENCIES,
  PAYROLL_FREQUENCY_LABELS,
  PAYROLL_RUN_TYPE_LABELS,
  PAYROLL_RUN_TYPES,
  PAYROLL_STATUS_LABELS,
  type PayrollFrequency,
  type PayrollRunType,
} from "@/lib/payroll/constants";
import {
  PAYROLL_ACTION_LABELS,
  type PayrollAction,
} from "@/lib/payroll/workflow";
import {
  createEncryptedPayrollTransaction,
  decryptPayrollAmount,
} from "@/lib/fhevm/browser";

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
  runType?: PayrollRunType;
  frequency?: PayrollFrequency;
  periodStart?: string;
  periodEnd?: string;
  payDate?: string;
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

type PayrollDraft = {
  runType: PayrollRunType;
  frequency: PayrollFrequency;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  reason: string;
  correctsPayrollId: string;
};

type PayrollReviewItem = {
  employeeId: string | null;
  name: string;
  email: string;
  walletAddress: string;
  role: string;
  salaryFrequency: PayrollFrequency;
  amount: string;
  currency: string;
};

type PayrollHistoryEvent = {
  status: string;
  action: string;
  at: string;
  by: string;
  note: string | null;
};

type EmployeePayrollRecord = {
  id: string;
  status: string;
  frequency: PayrollFrequency;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  commitmentId: string;
  payrollVersion: number;
};

type PayrollReview = {
  id: string;
  employeeCount: number;
  totalAmount: string;
  status: string;
  reference: string;
  runType: PayrollRunType;
  frequency: PayrollFrequency;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  currency: string;
  createdAt: string;
  reason: string | null;
  correctsPayrollId: string | null;
  failureReason: string | null;
  statusHistory: PayrollHistoryEvent[];
  items: PayrollReviewItem[];
  fhevmCommitment: {
    commitmentId: string;
    payrollVersion: number;
    transactionHash: string;
    confirmedAt: string;
  } | null;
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

function defaultPayrollDraft(): PayrollDraft {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monthText = String(month + 1).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const nextMonth = new Date(Date.UTC(year, month + 1, 1));
  const nextMonthText = String(nextMonth.getUTCMonth() + 1).padStart(2, "0");
  return {
    runType: "regular",
    frequency: "monthly",
    periodStart: `${year}-${monthText}-01`,
    periodEnd: `${year}-${monthText}-${String(lastDay).padStart(2, "0")}`,
    payDate: `${nextMonth.getUTCFullYear()}-${nextMonthText}-01`,
    reason: "",
    correctsPayrollId: "",
  };
}

function isPayrollFrequency(value: unknown): value is PayrollFrequency {
  return (
    typeof value === "string" &&
    (PAYROLL_FREQUENCIES as readonly string[]).includes(value)
  );
}

function isPayrollRunType(value: unknown): value is PayrollRunType {
  return (
    typeof value === "string" &&
    (PAYROLL_RUN_TYPES as readonly string[]).includes(value)
  );
}

function payrollStatusLabel(status: string) {
  return (PAYROLL_STATUS_LABELS as Record<string, string>)[status] ?? status;
}

function payrollActionLabel(action: string) {
  if (action === "created") return "Created";
  return (PAYROLL_ACTION_LABELS as Record<string, string>)[action] ?? action;
}

function formatPayrollTimestamp(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

const PAYROLL_ACTION_CONFIRMATIONS: Record<PayrollAction, string> = {
  approve:
    "Approve this payroll? It will move from draft to approved. No payment is executed.",
  process:
    "Start processing this payroll? It will move from approved to processing. No funds are moved.",
  fail:
    "Mark this payroll as failed? A failure reason is required. No funds are moved.",
  retry:
    "Retry this failed payroll? It will return to approved so it can be processed again safely.",
  reopen:
    "Reopen this payroll as a draft? The approval will be removed so the payroll can be reviewed again.",
};

const PAYROLL_ACTION_CONFIRM_LABELS: Record<PayrollAction, string> = {
  approve: "Confirm approval",
  process: "Confirm processing",
  fail: "Confirm failure",
  retry: "Confirm retry",
  reopen: "Confirm reopen",
};

export type WalletDetails = {
  address: string;
  provider: string;
  chainId: number;
  verifiedAt: string;
};

const sectionTitles: Record<WorkspaceSection, { title: string; subtitle: string }> = {
  payments: { title: "Payments", subtitle: "Prepare payment records. No blockchain transfer is executed." },
  payroll: { title: "Payroll", subtitle: "Create payroll drafts and commit encrypted salary values on BNB Testnet. No payment is sent." },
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
const dangerButton =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-danger/40 px-4 text-base text-danger transition-colors hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime focus-visible:ring-offset-2 focus-visible:ring-offset-ink-2 disabled:cursor-not-allowed disabled:opacity-60";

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
      ...(isPayrollRunType(item.runType) ? { runType: item.runType } : {}),
      ...(isPayrollFrequency(item.frequency) ? { frequency: item.frequency } : {}),
      ...(typeof item.periodStart === "string" ? { periodStart: item.periodStart } : {}),
      ...(typeof item.periodEnd === "string" ? { periodEnd: item.periodEnd } : {}),
      ...(typeof item.payDate === "string" ? { payDate: item.payDate } : {}),
      ...(typeof item.createdAt === "string" ? { createdAt: item.createdAt } : {}),
      ...(typeof item.reference === "string" ? { reference: item.reference } : {}),
    }];
  });
}

function parsePayrollReview(value: unknown): PayrollReview | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.totalAmount !== "string" ||
    typeof value.status !== "string" ||
    typeof value.reference !== "string"
  ) {
    return null;
  }

  const items = Array.isArray(value.items)
    ? value.items.flatMap((item): PayrollReviewItem[] => {
        if (
          !isRecord(item) ||
          typeof item.name !== "string" ||
          typeof item.email !== "string" ||
          typeof item.role !== "string" ||
          typeof item.amount !== "string"
        ) {
          return [];
        }
        return [{
          employeeId: typeof item.employeeId === "string" ? item.employeeId : null,
          name: item.name,
          email: item.email,
          walletAddress: typeof item.walletAddress === "string" ? item.walletAddress : "",
          role: item.role,
          salaryFrequency: isPayrollFrequency(item.salaryFrequency)
            ? item.salaryFrequency
            : "monthly",
          amount: item.amount,
          currency: typeof item.currency === "string" ? item.currency : "USD",
        }];
      })
    : [];

  const statusHistory = Array.isArray(value.statusHistory)
    ? value.statusHistory.flatMap((event): PayrollHistoryEvent[] => {
        if (
          !isRecord(event) ||
          typeof event.status !== "string" ||
          typeof event.action !== "string" ||
          typeof event.at !== "string"
        ) {
          return [];
        }
        return [{
          status: event.status,
          action: event.action,
          at: event.at,
          by: typeof event.by === "string" ? event.by : "",
          note: typeof event.note === "string" ? event.note : null,
        }];
      })
    : [];

  return {
    id: value.id,
    employeeCount:
      typeof value.employeeCount === "number" ? value.employeeCount : items.length,
    totalAmount: value.totalAmount,
    status: value.status,
    reference: value.reference,
    runType: isPayrollRunType(value.runType) ? value.runType : "regular",
    frequency: isPayrollFrequency(value.frequency) ? value.frequency : "monthly",
    periodStart: typeof value.periodStart === "string" ? value.periodStart : "",
    periodEnd: typeof value.periodEnd === "string" ? value.periodEnd : "",
    payDate: typeof value.payDate === "string" ? value.payDate : "",
    currency: typeof value.currency === "string" ? value.currency : "USD",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : "",
    reason: typeof value.reason === "string" ? value.reason : null,
    correctsPayrollId:
      typeof value.correctsPayrollId === "string" ? value.correctsPayrollId : null,
    failureReason:
      typeof value.failureReason === "string" ? value.failureReason : null,
    statusHistory,
    items,
    fhevmCommitment:
      isRecord(value.fhevmCommitment) &&
      typeof value.fhevmCommitment.commitmentId === "string" &&
      typeof value.fhevmCommitment.payrollVersion === "number" &&
      typeof value.fhevmCommitment.transactionHash === "string" &&
      typeof value.fhevmCommitment.confirmedAt === "string"
        ? {
            commitmentId: value.fhevmCommitment.commitmentId,
            payrollVersion: value.fhevmCommitment.payrollVersion,
            transactionHash: value.fhevmCommitment.transactionHash,
            confirmedAt: value.fhevmCommitment.confirmedAt,
          }
        : null,
  };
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

function PayrollDraftReview({
  payroll,
  onClose,
  onAction,
  onCommit,
  onDecrypt,
  committing,
  decrypting,
  decryptedAmount,
  wallet,
  confirmationPending,
}: {
  payroll: PayrollReview;
  onClose: () => void;
  onAction: (action: PayrollAction, failureReason?: string) => Promise<void>;
  onCommit: () => Promise<void>;
  onDecrypt: () => Promise<void>;
  committing: boolean;
  decrypting: boolean;
  decryptedAmount: string;
  wallet?: WalletDetails;
  confirmationPending: boolean;
}) {
  const [pendingAction, setPendingAction] = useState<PayrollAction | null>(null);
  const [failureReason, setFailureReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  function requestAction(action: PayrollAction) {
    setPendingAction(action);
    setFailureReason("");
    setActionError("");
    setActionNotice("");
  }

  async function confirmAction() {
    if (!pendingAction) return;
    if (pendingAction === "fail" && failureReason.trim().length < 3) {
      setActionError("Enter a failure reason of at least 3 characters.");
      return;
    }

    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      await onAction(
        pendingAction,
        pendingAction === "fail" ? failureReason.trim() : undefined,
      );
      setPendingAction(null);
      setFailureReason("");
      setActionNotice("Payroll status updated.");
    } catch (actionFailure) {
      setActionError(
        actionFailure instanceof Error
          ? actionFailure.message
          : "Unable to update payroll status.",
      );
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <section className="dash-rise dash-rise-delay-2 rounded-3xl border border-line bg-ink-2 p-5 md:p-6 xl:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-olive">Payroll review</p>
          <h2 className="mt-2 text-xl font-medium text-paper">
            {PAYROLL_RUN_TYPE_LABELS[payroll.runType]} payroll · {PAYROLL_FREQUENCY_LABELS[payroll.frequency]}
          </h2>
          <p className="mt-1 break-all text-sm text-ash">Reference {payroll.reference}</p>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-xs text-ash">{payrollStatusLabel(payroll.status)}</span>
      </div>

      <dl className="mt-5 grid gap-4 rounded-2xl border border-line bg-ink p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Pay period</dt>
          <dd className="mt-1.5 text-paper">{payroll.periodStart || "—"} to {payroll.periodEnd || "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Pay date</dt>
          <dd className="mt-1.5 text-paper">{payroll.payDate || "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Total amount</dt>
          <dd className="mt-1.5 font-mono text-paper">{payroll.totalAmount} {payroll.currency}</dd>
        </div>
        {payroll.reason && (
          <div className="sm:col-span-3">
            <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Reason</dt>
            <dd className="mt-1.5 text-paper/85">{payroll.reason}</dd>
          </div>
        )}
        {payroll.correctsPayrollId && (
          <div className="sm:col-span-3">
            <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Corrects payroll</dt>
            <dd className="mt-1.5 break-all font-mono text-paper/85">{payroll.correctsPayrollId}</dd>
          </div>
        )}
        {payroll.failureReason && (
          <div className="sm:col-span-3">
            <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-ash">Failure reason</dt>
            <dd className="mt-1.5 text-danger">{payroll.failureReason}</dd>
          </div>
        )}
      </dl>

      <div className="mt-5">
        <h3 className="text-sm font-medium text-paper">Selected employees ({payroll.items.length})</h3>
        {payroll.items.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-line bg-ink p-4 text-sm text-ash">No employee snapshots are available for this payroll.</p>
        ) : (
          <div className="mt-2 divide-y divide-line rounded-2xl border border-line bg-ink">
            {payroll.items.map((item, index) => (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={`${item.employeeId ?? item.email}-${index}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-paper">{item.name}</p>
                  <p className="mt-0.5 truncate text-xs text-ash">
                    {item.role} · {item.email}
                    {item.walletAddress ? ` · ${item.walletAddress}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm text-paper">{item.amount} {item.currency}</p>
                  <p className="mt-0.5 text-xs text-ash">{PAYROLL_FREQUENCY_LABELS[item.salaryFrequency]} · gross per pay period</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-5">
        <h3 className="text-sm font-medium text-paper">Status history ({payroll.statusHistory.length})</h3>
        {payroll.statusHistory.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-line bg-ink p-4 text-sm text-ash">No status changes recorded yet.</p>
        ) : (
          <ol className="mt-2 space-y-2">
            {payroll.statusHistory.map((event, index) => (
              <li className="rounded-2xl border border-line bg-ink px-4 py-3" key={`${event.at}-${index}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-paper">{payrollActionLabel(event.action)}</p>
                  <span className="rounded-full border border-line px-2 py-0.5 text-xs text-ash">{payrollStatusLabel(event.status)}</span>
                </div>
                <p className="mt-1 break-all text-xs text-ash">
                  {formatPayrollTimestamp(event.at)}
                  {event.by ? ` · by ${event.by}` : ""}
                </p>
                {event.note && <p className="mt-2 text-sm text-paper/85">{event.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-medium text-paper">Encrypted commitment</h3>
        {payroll.fhevmCommitment ? (
          <div className="mt-2 rounded-2xl border border-line bg-ink p-4 text-sm">
            <p className="text-paper/85">
              Confirmed on BNB Smart Chain Testnet · version {payroll.fhevmCommitment.payrollVersion}
            </p>
            <p className="mt-1 break-all font-mono text-xs text-ash">
              {payroll.fhevmCommitment.commitmentId}
            </p>
            <p className="mt-1 text-xs text-ash">
              {formatPayrollTimestamp(payroll.fhevmCommitment.confirmedAt)} · no payment executed
            </p>
            <button
              className={`${quietButton} mt-3`}
              disabled={decrypting || !wallet?.address}
              onClick={() => void onDecrypt()}
              type="button"
            >
              {decrypting ? "Decrypting…" : "Decrypt my authorized amount"}
            </button>
            {decryptedAmount && (
              <p className="mt-3 font-mono text-paper" role="status">
                Authorized decrypted amount: {decryptedAmount} USD
              </p>
            )}
          </div>
        ) : (
          <div className="mt-2 rounded-2xl border border-line bg-ink p-4">
            <p className="text-sm leading-5 text-ash">
              This payroll draft has no encrypted on-chain commitment. Every employee needs a unique BNB Testnet wallet.
            </p>
            <button
              className={`${limeButton} mt-3`}
              disabled={committing || !wallet?.address || wallet.chainId !== 97}
              onClick={() => void onCommit()}
              type="button"
            >
              {committing
                ? confirmationPending
                  ? "Confirming submitted transaction…"
                  : "Encrypting and submitting…"
                : confirmationPending
                  ? "Retry commitment confirmation"
                  : "Commit encrypted payroll"}
            </button>
            {(!wallet?.address || wallet.chainId !== 97) && (
              <p className="mt-2 text-xs text-danger">
                A verified BNB Smart Chain Testnet wallet is required.
              </p>
            )}
          </div>
        )}
      </div>
      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-medium text-paper">Workflow actions</h3>
        <p className="mt-1 text-xs leading-5 text-ash">
          Workflow actions change status only. No payment is executed and no funds are moved.
        </p>
        {actionError && <p className="mt-3 text-sm leading-5 text-danger" role="alert">{actionError}</p>}
        {actionNotice && <p className="mt-3 rounded-xl border border-line bg-ink px-3 py-2.5 text-sm text-paper/85" role="status">{actionNotice}</p>}

        {pendingAction ? (
          <div className="mt-3 rounded-2xl border border-line bg-ink p-4">
            <p className="text-sm leading-5 text-paper/85">{PAYROLL_ACTION_CONFIRMATIONS[pendingAction]}</p>
            {pendingAction === "fail" && (
              <label className="mt-3 block text-sm text-ash">
                Failure reason
                <input
                  className={`${inputClass} mt-2`}
                  maxLength={300}
                  minLength={3}
                  onChange={(event) => setFailureReason(event.target.value)}
                  value={failureReason}
                />
              </label>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={pendingAction === "fail" ? dangerButton : limeButton} disabled={actionBusy} onClick={() => void confirmAction()} type="button">
                {actionBusy ? "Updating…" : PAYROLL_ACTION_CONFIRM_LABELS[pendingAction]}
              </button>
              <button className={quietButton} disabled={actionBusy} onClick={() => { setPendingAction(null); setFailureReason(""); setActionError(""); }} type="button">Cancel</button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {payroll.status === "draft" && payroll.fhevmCommitment && (
              <button className={limeButton} onClick={() => requestAction("approve")} type="button">Approve payroll</button>
            )}
            {payroll.status === "draft" && !payroll.fhevmCommitment && (
              <p className="text-sm text-ash">Commit encrypted payroll before approval is available.</p>
            )}
            {payroll.status === "approved" && (
              <>
                <button className={limeButton} onClick={() => requestAction("process")} type="button">Start processing</button>
                <button className={quietButton} onClick={() => requestAction("reopen")} type="button">Reopen as draft</button>
              </>
            )}
            {payroll.status === "processing" && (
              <button className={dangerButton} onClick={() => requestAction("fail")} type="button">Mark failed</button>
            )}
            {payroll.status === "failed" && (
              <button className={limeButton} onClick={() => requestAction("retry")} type="button">Retry payroll</button>
            )}
            {!["draft", "approved", "processing", "failed"].includes(payroll.status) && (
              <p className="text-sm text-ash">No workflow actions are available for this status.</p>
            )}
          </div>
        )}
      </div>

      <button className={`${quietButton} mt-4`} onClick={onClose} type="button">Close review</button>
    </section>
  );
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
  const [employeePayrolls, setEmployeePayrolls] = useState<EmployeePayrollRecord[]>([]);
  const [decryptedEmployeeAmounts, setDecryptedEmployeeAmounts] = useState<Record<string, string>>({});
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [payment, setPayment] = useState({ receiver: "", amount: "", tokenSymbol: "USDC", description: "" });
  const [employee, setEmployee] = useState<EmployeeDraft>(emptyEmployee);
  const [payroll, setPayroll] = useState<PayrollDraft>(defaultPayrollDraft);
  const [payrollIdempotencyKey, setPayrollIdempotencyKey] = useState("");
  const [reviewPayroll, setReviewPayroll] = useState<PayrollReview | null>(null);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(section !== "wallet");
  const [submitting, setSubmitting] = useState(false);
  const [committingPayroll, setCommittingPayroll] = useState(false);
  const [pendingCommitment, setPendingCommitment] = useState<{
    payrollId: string;
    transaction: {
      transactionHash: Hex;
      payrollVersion: number;
      intentNonce: Hex;
      recipientMetadataHash: Hex;
    };
  } | null>(null);
  const [decryptingPayroll, setDecryptingPayroll] = useState(false);
  const [decryptedAmount, setDecryptedAmount] = useState("");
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
        const [employeeResponse, ownPayrollResponse] = await Promise.all([
          fetch("/api/employees?limit=100", { cache: "no-store" }),
          fetch("/api/payroll/employee?limit=50", { cache: "no-store" }),
        ]);
        const [employeeBody, ownPayrollBody]: unknown[] = await Promise.all([
          employeeResponse.json(),
          ownPayrollResponse.json(),
        ]);
        if (!employeeResponse.ok) throw new Error(errorText(employeeBody, "Unable to load employees."));
        if (!ownPayrollResponse.ok) throw new Error(errorText(ownPayrollBody, "Unable to load employee payroll records."));
        setEmployees(parseRows(employeeBody));
        setEmployeePayrolls(
          isRecord(ownPayrollBody) && Array.isArray(ownPayrollBody.items)
            ? ownPayrollBody.items.flatMap((item): EmployeePayrollRecord[] => {
                if (
                  !isRecord(item) ||
                  typeof item.id !== "string" ||
                  typeof item.status !== "string" ||
                  !isPayrollFrequency(item.frequency) ||
                  typeof item.commitmentId !== "string" ||
                  typeof item.payrollVersion !== "number"
                ) {
                  return [];
                }
                return [{
                  id: item.id,
                  status: item.status,
                  frequency: item.frequency,
                  periodStart: typeof item.periodStart === "string" ? item.periodStart : "",
                  periodEnd: typeof item.periodEnd === "string" ? item.periodEnd : "",
                  payDate: typeof item.payDate === "string" ? item.payDate : "",
                  commitmentId: item.commitmentId,
                  payrollVersion: item.payrollVersion,
                }];
              })
            : [],
        );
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
        if (payroll.runType === "correction" && !payroll.correctsPayrollId) {
          throw new Error("Select the payroll this correction belongs to.");
        }
        if (payroll.runType !== "regular" && !payroll.reason.trim()) {
          throw new Error("Enter a reason for this payroll run.");
        }

        const idempotencyKey = payrollIdempotencyKey || crypto.randomUUID();
        setPayrollIdempotencyKey(idempotencyKey);
        const body = await sendJson("/api/payroll", "POST", {
          runType: payroll.runType,
          frequency: payroll.frequency,
          periodStart: payroll.periodStart,
          periodEnd: payroll.periodEnd,
          payDate: payroll.payDate,
          employeeIds: selectedEmployeeIds,
          idempotencyKey,
          ...(payroll.reason.trim() ? { reason: payroll.reason.trim() } : {}),
          ...(payroll.runType === "correction"
            ? { correctsPayrollId: payroll.correctsPayrollId }
            : {}),
        });
        setSelectedEmployeeIds([]);
        setPayrollIdempotencyKey("");
        setPayroll((current) => ({ ...current, reason: "", correctsPayrollId: "" }));
        if (isRecord(body) && isRecord(body.payroll)) {
          const detail = parsePayrollReview(body.payroll);
          if (detail) setReviewPayroll(detail);
        }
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

  function updatePayroll(patch: Partial<PayrollDraft>) {
    setPayroll((current) => ({ ...current, ...patch }));
    setPayrollIdempotencyKey("");
  }

  function updatePayrollFrequency(frequency: PayrollFrequency) {
    setPayroll((current) => ({ ...current, frequency }));
    setSelectedEmployeeIds((current) =>
      current.filter((id) => {
        const selected = employees.find((item) => item.id === id);
        return (selected?.salaryFrequency ?? "monthly") === frequency;
      }),
    );
    setPayrollIdempotencyKey("");
  }

  function togglePayrollEmployee(id: string, checked: boolean) {
    setSelectedEmployeeIds((current) =>
      checked ? [...current, id] : current.filter((employeeId) => employeeId !== id),
    );
    setPayrollIdempotencyKey("");
  }

  async function openPayrollReview(id: string) {
    setError("");
    setDecryptedAmount("");
    try {
      const response = await fetch(`/api/payroll/${id}`, { cache: "no-store" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorText(body, "Unable to load payroll draft."));
      const detail = isRecord(body) ? parsePayrollReview(body.payroll) : null;
      if (!detail) throw new Error("Unable to read payroll draft.");
      setReviewPayroll(detail);
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Unable to load payroll draft.");
    }
  }

  async function handlePayrollAction(action: PayrollAction, failureReason?: string) {
    if (!reviewPayroll) throw new Error("Select a payroll before changing its status.");
    setError("");
    setNotice("");
    const body = await sendJson(`/api/payroll/${reviewPayroll.id}`, "PATCH", {
      action,
      ...(action === "fail" ? { failureReason } : {}),
    });
    if (isRecord(body) && isRecord(body.payroll)) {
      const detail = parsePayrollReview(body.payroll);
      if (detail) setReviewPayroll(detail);
    }
    setNotice(
      isRecord(body) && typeof body.notice === "string"
        ? body.notice
        : "Payroll status updated.",
    );
    await loadWorkspace();
  }

  async function loadFhevmConfig() {
    const response = await fetch("/api/fhevm/config", { cache: "no-store" });
    const body: unknown = await response.json();
    if (!response.ok) {
      throw new Error(errorText(body, "FHEVM is not configured."));
    }
    if (
      !isRecord(body) ||
      body.chainId !== 97 ||
      typeof body.contractAddress !== "string" ||
      !isAddress(body.contractAddress) ||
      typeof body.rpcUrl !== "string" ||
      typeof body.keyVerificationRpcUrl !== "string"
    ) {
      throw new Error("FHEVM configuration is invalid.");
    }
    return {
      chainId: 97 as const,
      contractAddress: getAddress(body.contractAddress),
      rpcUrl: body.rpcUrl,
      keyVerificationRpcUrl: body.keyVerificationRpcUrl,
    };
  }

  async function commitPayroll() {
    if (!reviewPayroll || !wallet?.address) {
      throw new Error("A verified company wallet is required to commit payroll.");
    }
    if (reviewPayroll.status !== "draft" || reviewPayroll.fhevmCommitment) {
      throw new Error("Only an uncommitted payroll draft can be committed.");
    }
    setCommittingPayroll(true);
    setError("");
    setNotice("");
    let transaction =
      pendingCommitment?.payrollId === reviewPayroll.id
        ? pendingCommitment.transaction
        : null;
    try {
      if (!transaction) {
        const addresses = reviewPayroll.items.map((item) => {
          if (!isAddress(item.walletAddress)) {
            throw new Error(`Add a valid wallet address for ${item.name} before committing.`);
          }
          return getAddress(item.walletAddress);
        });
        const config = await loadFhevmConfig();
        transaction = await createEncryptedPayrollTransaction(
          config,
          {
            payrollId: reviewPayroll.id,
            payrollVersion: 1,
            periodStart: reviewPayroll.periodStart,
            periodEnd: reviewPayroll.periodEnd,
            payDate: reviewPayroll.payDate,
            currency: reviewPayroll.currency,
            employeeAddresses: addresses,
            amounts: reviewPayroll.items.map((item) => item.amount),
          },
          wallet.address,
        );
        setPendingCommitment({ payrollId: reviewPayroll.id, transaction });
      }
      const body = await sendJson(
        `/api/payroll/${reviewPayroll.id}/commitment`,
        "POST",
        transaction,
      );
      if (isRecord(body) && isRecord(body.payroll)) {
        const detail = parsePayrollReview(body.payroll);
        if (detail) setReviewPayroll(detail);
      }
      setPendingCommitment(null);
      setNotice(
        isRecord(body) && typeof body.notice === "string"
          ? body.notice
          : "Encrypted commitment recorded and confirmed.",
      );
      await loadWorkspace();
    } catch (commitError) {
      setError(
        `${commitError instanceof Error ? commitError.message : "Encrypted payroll could not be committed."}${
          transaction
            ? " The transaction was already submitted; retry confirmation instead of submitting another transaction."
            : ""
        }`,
      );
    } finally {
      setCommittingPayroll(false);
    }
  }

  async function decryptPayrollAmountForWallet(payrollId: string) {
    if (!wallet?.address) {
      throw new Error("A verified wallet is required to decrypt payroll.");
    }
    setDecryptingPayroll(true);
    setError("");
    setDecryptedAmount("");
    try {
      const [config, response] = await Promise.all([
        loadFhevmConfig(),
        fetch(`/api/payroll/${payrollId}/ciphertext`, {
          cache: "no-store",
        }),
      ]);
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(errorText(body, "You are not authorized to decrypt this payroll."));
      }
      if (
        !isRecord(body) ||
        typeof body.handle !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(body.handle) ||
        typeof body.contractAddress !== "string" ||
        !isAddress(body.contractAddress) ||
        typeof body.ownerAddress !== "string" ||
        !isAddress(body.ownerAddress)
      ) {
        throw new Error("Encrypted payroll handle is invalid.");
      }
      const amount = await decryptPayrollAmount(
        config,
        {
          handle: body.handle as Hex,
          contractAddress: getAddress(body.contractAddress) as Address,
          ownerAddress: getAddress(body.ownerAddress) as Address,
        },
        wallet.address,
      );
      if (reviewPayroll?.id === payrollId) {
        setDecryptedAmount(amount);
      } else {
        setDecryptedEmployeeAmounts((current) => ({ ...current, [payrollId]: amount }));
      }
    } catch (decryptError) {
      setError(
        decryptError instanceof Error
          ? decryptError.message
          : "The encrypted payroll amount could not be decrypted.",
      );
    } finally {
      setDecryptingPayroll(false);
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
            Wallet verification required no transaction. PAYNIX never holds your keys. Confidential payroll transactions are submitted only when you choose to use them; no tokens are transferred.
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
                      {section === "employees" ? <span className="text-sm font-medium text-paper">{row.name?.slice(0, 1)}</span> : section === "payroll" ? <FileText size={15} aria-hidden="true" /> : row.status === "incoming" ? <ArrowDownLeft size={15} aria-hidden="true" /> : <ArrowUpRight size={15} aria-hidden="true" />}
                    </div>
                    <div className="min-w-[140px] flex-1">
                      <p className="truncate text-base font-medium text-paper">
                        {section === "payroll"
                          ? `${row.employeeCount ?? 0} employees · ${PAYROLL_RUN_TYPE_LABELS[row.runType ?? "regular"]}`
                          : row.name ?? row.receiver ?? (row.totalAmount ? `${row.employeeCount ?? 0} employees` : "Record")}
                      </p>
                      <p className="mt-1 truncate text-sm text-ash">
                        {section === "employees"
                          ? `${row.role ?? "Employee"} · ${row.email ?? ""}`
                          : section === "payroll"
                            ? `${row.periodStart ?? "—"} to ${row.periodEnd ?? "—"}${row.payDate ? ` · pay ${row.payDate}` : ""}`
                            : row.description || row.status || (row.createdAt ? new Date(row.createdAt).toLocaleDateString() : "Record")}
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
                          <p className="font-mono text-base text-paper">{row.totalAmount ? `${row.totalAmount} ${row.currency ?? "USD"}` : row.amount ? `${row.amount} ${row.tokenSymbol ?? ""}` : ""}</p>
                          {row.status && (
                            <p className="mt-1 text-xs capitalize text-ash">
                              {section === "payroll" ? payrollStatusLabel(row.status) : row.status}
                              {section === "payroll" && ` · ${PAYROLL_FREQUENCY_LABELS[row.frequency ?? "monthly"]}`}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                    {section === "employees" && (
                      <div className="flex gap-1">
                        <button aria-label={`Edit ${row.name ?? "employee"}`} className="grid size-8 place-items-center rounded-lg text-ash transition-colors hover:bg-ink hover:text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime" onClick={() => startEditing(row)} type="button"><Pencil size={14} aria-hidden="true" /></button>
                        <button aria-label={`Remove ${row.name ?? "employee"}`} className="grid size-8 place-items-center rounded-lg text-ash transition-colors hover:bg-ink hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime" onClick={() => void removeEmployee(row.id)} type="button"><Trash2 size={14} aria-hidden="true" /></button>
                      </div>
                    )}
                    {section === "payroll" && (
                      <button aria-label={`Review payroll draft ${row.reference ?? row.id}`} className="grid size-8 place-items-center rounded-lg text-ash transition-colors hover:bg-ink hover:text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime" onClick={() => void openPayrollReview(row.id)} type="button"><Eye size={14} aria-hidden="true" /></button>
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
                    <label className="block text-sm text-ash">Wallet address <span className="text-ash/60">(required for confidential payroll; verify it with the employee)</span><input className={`${inputClass} mt-2`} maxLength={128} onChange={(event) => setEmployee({ ...employee, walletAddress: event.target.value })} value={employee.walletAddress} /></label>
                  </>
                )}
                {section === "payroll" && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm text-ash">
                        Run type
                        <select className={`${inputClass} mt-2`} onChange={(event) => updatePayroll({ runType: event.target.value as PayrollRunType })} required value={payroll.runType}>
                          {PAYROLL_RUN_TYPES.map((runType) => (
                            <option key={runType} value={runType}>{PAYROLL_RUN_TYPE_LABELS[runType]}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm text-ash">
                        Pay frequency
                        <select className={`${inputClass} mt-2`} onChange={(event) => updatePayrollFrequency(event.target.value as PayrollFrequency)} required value={payroll.frequency}>
                          {PAYROLL_FREQUENCIES.map((frequency) => (
                            <option key={frequency} value={frequency}>{PAYROLL_FREQUENCY_LABELS[frequency]}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm text-ash">
                        Period start
                        <input className={`${inputClass} mt-2`} onChange={(event) => updatePayroll({ periodStart: event.target.value })} required type="date" value={payroll.periodStart} />
                      </label>
                      <label className="block text-sm text-ash">
                        Period end
                        <input className={`${inputClass} mt-2`} onChange={(event) => updatePayroll({ periodEnd: event.target.value })} required type="date" value={payroll.periodEnd} />
                      </label>
                    </div>
                    <label className="block text-sm text-ash">
                      Pay date
                      <input className={`${inputClass} mt-2`} onChange={(event) => updatePayroll({ payDate: event.target.value })} required type="date" value={payroll.payDate} />
                    </label>
                    {payroll.runType === "correction" && (
                      <label className="block text-sm text-ash">
                        Original payroll
                        <select className={`${inputClass} mt-2`} onChange={(event) => updatePayroll({ correctsPayrollId: event.target.value })} required value={payroll.correctsPayrollId}>
                          <option value="">Select a payroll draft</option>
                          {rows.map((row) => (
                            <option key={row.id} value={row.id}>
                              {(row.reference ?? row.id).slice(0, 18)} · {row.periodStart ?? "—"} to {row.periodEnd ?? "—"} · {row.totalAmount ?? "—"} {row.currency ?? "USD"}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="block text-sm text-ash">
                      Reason {payroll.runType === "regular" ? <span className="text-ash/60">(optional)</span> : <span className="text-danger">(required)</span>}
                      <input className={`${inputClass} mt-2`} maxLength={300} minLength={3} onChange={(event) => updatePayroll({ reason: event.target.value })} required={payroll.runType !== "regular"} value={payroll.reason} />
                    </label>
                    <fieldset className="max-h-64 space-y-2 overflow-auto rounded-xl border border-line p-3">
                      <legend className="px-1 text-sm text-ash">Select employees ({selectedEmployeeIds.length} selected)</legend>
                      {employees.length === 0 ? (
                        <p className="py-3 text-sm text-ash">Add employees before creating payroll.</p>
                      ) : employees.map((item) => {
                        const employeeFrequency = item.salaryFrequency ?? "monthly";
                        const employeeCurrency = item.currency ?? "USD";
                        const matches = employeeFrequency === payroll.frequency && employeeCurrency === "USD";
                        return (
                          <label className={`flex items-center justify-between gap-3 py-1.5 text-sm ${matches ? "cursor-pointer text-paper/85" : "cursor-not-allowed text-ash"}`} key={item.id}>
                            <span className="flex items-center gap-2">
                              <input className="accent-lime" checked={matches && selectedEmployeeIds.includes(item.id)} disabled={!matches} onChange={(event) => togglePayrollEmployee(item.id, event.target.checked)} type="checkbox" />
                              {item.name} <span className="text-ash">{item.role}</span>
                            </span>
                            <span className="text-right">
                              <span className="block font-mono">{item.salaryAmount ?? "—"} {employeeCurrency}</span>
                              <span className={`block text-xs ${matches ? "text-ash" : "text-danger"}`}>
                                {PAYROLL_FREQUENCY_LABELS[employeeFrequency]} gross{matches ? "" : " · mismatch"}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </fieldset>
                    <p className="text-xs leading-5 text-ash">
                      Only employees whose salary frequency matches the payroll frequency can be selected. Every selected employee needs a unique BNB Testnet wallet address for FHE access. The server calculates the total in USD; no payment is executed.
                    </p>
                  </>
                )}
                {error && <p className="text-sm leading-5 text-danger" role="alert">{error}</p>}
                {notice && <p className="rounded-xl border border-line bg-ink px-3 py-2.5 text-sm leading-5 text-paper/85" role="status">{notice}</p>}
                <button className={`${limeButton} w-full`} disabled={submitting} type="submit">
                  <Plus size={15} aria-hidden="true" /> {submitting ? "Saving…" : section === "payments" ? "Create record" : section === "employees" ? editingId ? "Save changes" : "Add employee" : "Create payroll draft"}
                </button>
                {section === "employees" && editingId && <button className={`${quietButton} w-full`} onClick={() => { setEditingId(""); setEmployee(emptyEmployee()); }} type="button">Cancel edit</button>}
              </form>
            </section>
          )}

          {section === "payroll" && (
            <>
              {reviewPayroll && (
                <PayrollDraftReview
                  payroll={reviewPayroll}
                  onAction={handlePayrollAction}
                  onCommit={commitPayroll}
                  onDecrypt={() => decryptPayrollAmountForWallet(reviewPayroll.id)}
                  committing={committingPayroll}
                  decrypting={decryptingPayroll}
                  decryptedAmount={decryptedAmount}
                  wallet={wallet}
                  confirmationPending={pendingCommitment?.payrollId === reviewPayroll.id}
                  onClose={() => setReviewPayroll(null)}
                />
              )}
              {employeePayrolls.length > 0 && (
                <section className="dash-rise dash-rise-delay-2 rounded-3xl border border-line bg-ink-2 p-5 md:p-6 xl:col-span-2">
                  <h2 className="text-lg font-medium text-paper">Payrolls shared with your verified wallet</h2>
                  <p className="mt-1 text-sm leading-5 text-ash">
                    Only your own encrypted salary can be decrypted. The employer’s total and other employees’ amounts are not returned.
                  </p>
                  <div className="mt-4 divide-y divide-line">
                    {employeePayrolls.map((record) => (
                      <div className="flex flex-wrap items-center justify-between gap-3 py-3" key={record.id}>
                        <div>
                          <p className="text-sm font-medium text-paper">
                            {record.periodStart || "Payroll"} to {record.periodEnd || "—"} · {PAYROLL_FREQUENCY_LABELS[record.frequency]}
                          </p>
                          <p className="mt-1 text-xs text-ash">
                            Pay date {record.payDate || "—"} · encrypted commitment v{record.payrollVersion}
                          </p>
                          {decryptedEmployeeAmounts[record.id] && (
                            <p className="mt-2 font-mono text-sm text-paper" role="status">
                              Your decrypted salary: {decryptedEmployeeAmounts[record.id]} USD
                            </p>
                          )}
                        </div>
                        <button
                          className={quietButton}
                          disabled={decryptingPayroll || !wallet?.address}
                          onClick={() => void decryptPayrollAmountForWallet(record.id)}
                          type="button"
                        >
                          {decryptingPayroll ? "Decrypting…" : "Decrypt my salary"}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {error && (rows.length > 0 || section === "settings") && <p className="text-sm text-danger" role="alert">{error}</p>}
          {notice && section === "settings" && <p className="text-sm text-paper/85" role="status">{notice}</p>}
        </div>
      )}
    </div>
  );
}
