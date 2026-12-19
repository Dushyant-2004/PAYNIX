import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fromScaledAmount,
  isPayrollTotalInRange,
  MAX_PAYROLL_TOTAL_SCALED,
  sumScaledAmounts,
  toScaledAmount,
} from "@/lib/utils/money";

test("money converts decimal strings to scaled BigInt values", () => {
  assert.equal(toScaledAmount("1"), 100_000_000n);
  assert.equal(toScaledAmount("0.10"), 10_000_000n);
  assert.equal(toScaledAmount("0.00000001"), 1n);
  assert.equal(toScaledAmount("999999999999.99999999"), 99_999_999_999_999_999_999n);
});

test("money rejects malformed, negative, exponent, and over-precision strings", () => {
  for (const invalid of [
    "",
    " ",
    "-1",
    "+1",
    "1e3",
    "1.000000000",
    ".5",
    "1.",
    "01",
    "1,000",
    "NaN",
    "1.2.3",
    "999999999999999.99999999",
  ]) {
    assert.throws(() => toScaledAmount(invalid), RangeError, invalid);
  }

  assert.throws(() => toScaledAmount(123), RangeError);
  assert.throws(() => sumScaledAmounts(["1", "-2"]), RangeError);
});

test("money round-trips through scaled BigInt without floating point", () => {
  for (const [input, expected] of [
    ["0", "0"],
    ["1", "1"],
    ["0.10", "0.1"],
    ["0.00000001", "0.00000001"],
    ["123456789012.12345678", "123456789012.12345678"],
    ["999999999999.99999999", "999999999999.99999999"],
  ]) {
    assert.equal(fromScaledAmount(toScaledAmount(input)), expected);
  }
});

test("money formats the maximum payroll total exactly and rejects negative scaled values", () => {
  assert.equal(
    toScaledAmount("99999999999999.99999999"),
    MAX_PAYROLL_TOTAL_SCALED,
  );
  assert.equal(
    fromScaledAmount(MAX_PAYROLL_TOTAL_SCALED),
    "99999999999999.99999999",
  );
  assert.throws(() => fromScaledAmount(-1n), RangeError);
  assert.throws(() => fromScaledAmount(-100_000_000n), RangeError);
  assert.throws(() => fromScaledAmount(1), RangeError);
});

test("money sums decimal strings exactly", () => {
  assert.equal(fromScaledAmount(sumScaledAmounts(["0.1", "0.2"])), "0.3");
  assert.equal(
    fromScaledAmount(sumScaledAmounts(["999999999999.99999999", "0.00000001"])),
    "1000000000000",
  );
  assert.equal(sumScaledAmounts([]), 0n);
});

test("payroll total range rejects overflow and negative values", () => {
  assert.equal(isPayrollTotalInRange(0n), true);
  assert.equal(isPayrollTotalInRange(MAX_PAYROLL_TOTAL_SCALED), true);
  assert.equal(isPayrollTotalInRange(MAX_PAYROLL_TOTAL_SCALED + 1n), false);
  assert.equal(isPayrollTotalInRange(-1n), false);
});
