import type { PayrollStatus } from "@/lib/payroll/constants";
import { isPayrollTotalInRange, toScaledAmount } from "@/lib/utils/money";

export const PAYROLL_ACTIONS = [
  "approve",
  "process",
  "fail",
  "retry",
  "reopen",
] as const;

export type PayrollAction = (typeof PAYROLL_ACTIONS)[number];

export const PAYROLL_ACTION_LABELS: Record<PayrollAction, string> = {
  approve: "Approve payroll",
  process: "Start processing",
  fail: "Mark failed",
  retry: "Retry payroll",
  reopen: "Reopen as draft",
};

export type PayrollTransition = {
  from: PayrollStatus;
  to: PayrollStatus;
};

export const PAYROLL_TRANSITIONS: Record<PayrollAction, PayrollTransition> = {
  approve: { from: "draft", to: "approved" },
  process: { from: "approved", to: "processing" },
  fail: { from: "processing", to: "failed" },
  retry: { from: "failed", to: "approved" },
  reopen: { from: "approved", to: "draft" },
};

export function canTransitionPayroll(
  status: string | undefined,
  action: PayrollAction,
) {
  return PAYROLL_TRANSITIONS[action].from === status;
}

export interface PayrollApprovalCandidate {
  employeeIds?: unknown;
  totalAmount?: unknown;
  currency?: unknown;
  items?: Array<{ walletAddress?: unknown }>;
  fhevmCommitments?: Array<{
    chainId?: unknown;
    contractAddress?: unknown;
    employeeAddresses?: unknown;
    confirmedAt?: unknown;
  }>;
}

export function getPayrollApprovalIssue(payroll: PayrollApprovalCandidate) {
  if (!Array.isArray(payroll.employeeIds) || payroll.employeeIds.length === 0) {
    return "A payroll must include at least one employee before it can be approved.";
  }
  if (typeof payroll.totalAmount !== "string") {
    return "A payroll total is required before approval.";
  }

  let total: bigint;
  try {
    total = toScaledAmount(payroll.totalAmount);
  } catch {
    return "The payroll total is invalid.";
  }
  if (total <= 0n) {
    return "The payroll total must be greater than zero.";
  }
  if (!isPayrollTotalInRange(total)) {
    return "The payroll total is outside the supported range.";
  }
  if (payroll.currency !== undefined && payroll.currency !== "USD") {
    return "Only USD payrolls can be approved.";
  }

  const commitment = payroll.fhevmCommitments?.at(-1);
  if (
    payroll.employeeIds.length > 100 ||
    !commitment ||
    commitment.chainId !== 97 ||
    typeof commitment.contractAddress !== "string" ||
    !commitment.confirmedAt ||
    !Array.isArray(commitment.employeeAddresses) ||
    commitment.employeeAddresses.length !== payroll.employeeIds.length
  ) {
    return "An on-chain encrypted payroll commitment is required before approval.";
  }
  if (
    !Array.isArray(payroll.items) ||
    payroll.items.length !== payroll.employeeIds.length ||
    payroll.items.some(
      (item) =>
        typeof item.walletAddress !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(item.walletAddress),
    )
  ) {
    return "Every employee must have a valid wallet address before approval.";
  }
  if (
    commitment.employeeAddresses.some((address, index) => {
      const itemAddress = payroll.items?.[index]?.walletAddress;
      return (
        typeof address !== "string" ||
        typeof itemAddress !== "string" ||
        address.toLowerCase() !== itemAddress.toLowerCase()
      );
    })
  ) {
    return "The encrypted commitment recipients do not match the payroll employees.";
  }

  return null;
}
