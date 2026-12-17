const DECIMAL_SCALE = 100_000_000n;

export function toScaledAmount(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * DECIMAL_SCALE + BigInt(fraction.padEnd(8, "0"));
}

export function fromScaledAmount(value: bigint) {
  const whole = value / DECIMAL_SCALE;
  const fraction = (value % DECIMAL_SCALE).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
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
