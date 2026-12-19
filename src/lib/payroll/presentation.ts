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
  reason?: string;
  correctsPayrollId?: IdLike | string | null;
  createdAt?: Date | string;
  requestHash?: string;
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
