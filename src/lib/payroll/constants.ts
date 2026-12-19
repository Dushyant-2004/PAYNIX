export const PAYROLL_FREQUENCIES = [
  "weekly",
  "biweekly",
  "semimonthly",
  "monthly",
] as const;

export type PayrollFrequency = (typeof PAYROLL_FREQUENCIES)[number];

export const PAYROLL_FREQUENCY_LABELS: Record<PayrollFrequency, string> = {
  weekly: "Weekly",
  biweekly: "Biweekly",
  semimonthly: "Semimonthly",
  monthly: "Monthly",
};

export const PAYROLL_RUN_TYPES = ["regular", "off-cycle", "correction"] as const;

export type PayrollRunType = (typeof PAYROLL_RUN_TYPES)[number];

export const PAYROLL_RUN_TYPE_LABELS: Record<PayrollRunType, string> = {
  regular: "Regular",
  "off-cycle": "Off-cycle",
  correction: "Correction",
};

export const PAYROLL_STATUSES = [
  "draft",
  "approved",
  "processing",
  "paid",
  "failed",
  "needs-review",
] as const;

export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];

export const PAYROLL_STATUS_LABELS: Record<PayrollStatus, string> = {
  draft: "Draft",
  approved: "Approved",
  processing: "Processing",
  paid: "Paid",
  failed: "Failed",
  "needs-review": "Needs review",
};

export const LEGACY_PAYROLL_STATUSES = ["pending", "completed"] as const;

export type LegacyPayrollStatus = (typeof LEGACY_PAYROLL_STATUSES)[number];

export const SUPPORTED_PAYROLL_CURRENCIES = ["USD"] as const;

export type PayrollCurrency = (typeof SUPPORTED_PAYROLL_CURRENCIES)[number];

// Weekly periods are anchored to Monday and run through Sunday.
// Biweekly periods are anchored to this Monday and repeat every other week.
export const BIWEEKLY_ANCHOR_DATE = "2024-01-01";
