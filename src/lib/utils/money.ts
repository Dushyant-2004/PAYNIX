const DECIMAL_SCALE = 100_000_000n;
const MONEY_PATTERN = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,8})?$/;

export const MAX_PAYROLL_TOTAL_SCALED = 10n ** 22n - 1n;

export function toScaledAmount(value: string) {
  if (typeof value !== "string" || !MONEY_PATTERN.test(value)) {
    throw new RangeError("Invalid monetary amount.");
  }
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * DECIMAL_SCALE + BigInt(fraction.padEnd(8, "0"));
}

export function fromScaledAmount(value: bigint) {
  if (typeof value !== "bigint" || value < 0n) {
    throw new RangeError("Scaled monetary amount must be a non-negative bigint.");
  }
  const whole = value / DECIMAL_SCALE;
  const fraction = (value % DECIMAL_SCALE).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function sumScaledAmounts(values: string[]) {
  return values.reduce((total, value) => total + toScaledAmount(value), 0n);
}

export function isPayrollTotalInRange(value: bigint) {
  return value >= 0n && value <= MAX_PAYROLL_TOTAL_SCALED;
}

export function serializeRecord<T extends { _id: { toString(): string }; createdAt: Date }>(
  record: T,
) {
  return {
    ...record,
    _id: record._id.toString(),
    createdAt: record.createdAt.toISOString(),
  };
}
