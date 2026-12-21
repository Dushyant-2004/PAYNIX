import type {
  PayrollCurrency,
  PayrollFrequency,
  PayrollRunType,
} from "@/lib/payroll/constants";

type IdLike = { toString(): string };

export interface PayrollItemSource {
  employeeId?: IdLike | string | null;
  name: string;
  email: string;
  walletAddress?: string;
  role: string;
  salaryFrequency?: PayrollFrequency;
  amount: string;
  currency?: PayrollCurrency;
}

export interface PayrollStatusEventSource {
  status: string;
  action: string;
  at: Date | string;
  by: IdLike | string;
  note?: string | null;
}

export interface PayrollSource {
  _id: IdLike;
  employeeIds?: Array<IdLike | string>;
  totalAmount: string;
  status: string;
  reference: string;
  runType?: PayrollRunType;
  frequency?: PayrollFrequency;
  periodStart?: string;
  periodEnd?: string;
  payDate?: string;
  currency?: PayrollCurrency;
  items?: PayrollItemSource[];
  statusHistory?: PayrollStatusEventSource[];
  reason?: string;
  correctsPayrollId?: IdLike | string | null;
  failureReason?: string;
  approvedAt?: Date | string;
  processingAt?: Date | string;
  failedAt?: Date | string;
  createdAt?: Date | string;
  requestHash?: string;
  fhevmCommitments?: Array<{
    chainId: number;
    contractAddress: string;
    commitmentId: string;
    payrollId: string;
    payrollVersion: number;
    recipientMetadataHash: string;
    transactionHash: string;
    blockNumber: number;
    employerAddress: string;
    employeeAddresses: string[];
    confirmedAt: Date | string;
  }>;
}

function toId(value: IdLike | string | null | undefined) {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : value.toString();
}

function toIsoDate(value: Date | string | undefined) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function toOptionalIsoDate(value: Date | string | undefined) {
  return value ? toIsoDate(value) : null;
}

export function serializePayrollSummary(source: PayrollSource) {
  const employeeIds = source.employeeIds ?? [];
  const items = source.items ?? [];
  return {
    id: source._id.toString(),
    employeeCount: employeeIds.length > 0 ? employeeIds.length : items.length,
    totalAmount: source.totalAmount,
    status: source.status,
    reference: source.reference,
    runType: source.runType ?? "regular",
    frequency: source.frequency ?? "monthly",
    periodStart: source.periodStart ?? null,
    periodEnd: source.periodEnd ?? null,
    payDate: source.payDate ?? null,
    currency: source.currency ?? "USD",
    createdAt: toIsoDate(source.createdAt),
    fhevmCommitment: source.fhevmCommitments?.length
      ? {
          ...source.fhevmCommitments[source.fhevmCommitments.length - 1],
          confirmedAt: toIsoDate(
            source.fhevmCommitments[source.fhevmCommitments.length - 1].confirmedAt,
          ),
        }
      : null,
  };
}

export function serializePayrollDetail(source: PayrollSource) {
  return {
    ...serializePayrollSummary(source),
    employeeIds: (source.employeeIds ?? []).flatMap((employeeId) => {
      const id = toId(employeeId);
      return id ? [id] : [];
    }),
    reason: source.reason ?? null,
    correctsPayrollId: toId(source.correctsPayrollId),
    failureReason: source.failureReason ?? null,
    approvedAt: toOptionalIsoDate(source.approvedAt),
    processingAt: toOptionalIsoDate(source.processingAt),
    failedAt: toOptionalIsoDate(source.failedAt),
    statusHistory: (source.statusHistory ?? []).map((event) => ({
      status: event.status,
      action: event.action,
      at: toIsoDate(event.at),
      by: toId(event.by) ?? "",
      note: event.note ?? null,
    })),
    items: (source.items ?? []).map((item) => ({
      employeeId: toId(item.employeeId),
      name: item.name,
      email: item.email,
      walletAddress: item.walletAddress ?? "",
      role: item.role,
      salaryFrequency: item.salaryFrequency ?? "monthly",
      amount: item.amount,
      currency: item.currency ?? "USD",
    })),
  };
}
