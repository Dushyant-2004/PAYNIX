import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  daysBetween,
  formatIsoDate,
  isPeriodAligned,
  isValidIsoDate,
  parseIsoDate,
} from "@/lib/payroll/periods";

test("ISO date helpers reject impossible dates and handle leap years", () => {
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2026-02-30"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("2026-00-10"), false);
  assert.equal(isValidIsoDate("2026-1-1"), false);
  assert.equal(parseIsoDate("not-a-date"), null);

  // Date.UTC treats 0-99 as 1900-1999, so these years are explicitly unsupported.
  assert.equal(isValidIsoDate("0000-01-01"), false);
  assert.equal(isValidIsoDate("0099-12-31"), false);
  assert.equal(parseIsoDate("0099-12-31"), null);
  assert.equal(isValidIsoDate("0100-01-01"), true);

  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDays("2024-02-29", 1), "2024-03-01");
  assert.equal(formatIsoDate(new Date(Date.UTC(2026, 11, 31))), "2026-12-31");
  assert.equal(daysBetween("2024-01-01", "2024-01-14"), 13);
});

test("weekly periods are anchored to Monday through Sunday", () => {
  assert.equal(isPeriodAligned("weekly", "2024-01-01", "2024-01-07"), true);
  assert.equal(isPeriodAligned("weekly", "2024-01-08", "2024-01-14"), true);

  // Tuesday start and 8-day duration are rejected even though the duration is a week.
  assert.equal(isPeriodAligned("weekly", "2024-01-02", "2024-01-08"), false);
  assert.equal(isPeriodAligned("weekly", "2024-01-01", "2024-01-08"), false);
  assert.equal(isPeriodAligned("weekly", "2024-01-07", "2024-01-13"), false);
});

test("biweekly periods align to the fixed Monday anchor, not only 14 days", () => {
  assert.equal(isPeriodAligned("biweekly", "2024-01-01", "2024-01-14"), true);
  assert.equal(isPeriodAligned("biweekly", "2024-01-15", "2024-01-28"), true);

  // Monday of an off week has the right duration but wrong anchor parity.
  assert.equal(isPeriodAligned("biweekly", "2024-01-08", "2024-01-21"), false);
  assert.equal(isPeriodAligned("biweekly", "2024-01-02", "2024-01-15"), false);
  assert.equal(isPeriodAligned("biweekly", "2024-01-01", "2024-01-15"), false);
});

test("monthly periods are full calendar months", () => {
  assert.equal(isPeriodAligned("monthly", "2026-12-01", "2026-12-31"), true);
  assert.equal(isPeriodAligned("monthly", "2024-02-01", "2024-02-29"), true);
  assert.equal(isPeriodAligned("monthly", "2023-02-01", "2023-02-28"), true);

  assert.equal(isPeriodAligned("monthly", "2026-12-01", "2026-12-30"), false);
  assert.equal(isPeriodAligned("monthly", "2026-12-02", "2026-12-31"), false);
  assert.equal(isPeriodAligned("monthly", "2026-12-01", "2027-01-31"), false);
});

test("semimonthly periods are 1-15 or 16-last day of the same month", () => {
  assert.equal(isPeriodAligned("semimonthly", "2026-12-01", "2026-12-15"), true);
  assert.equal(isPeriodAligned("semimonthly", "2026-12-16", "2026-12-31"), true);
  assert.equal(isPeriodAligned("semimonthly", "2024-02-16", "2024-02-29"), true);

  assert.equal(isPeriodAligned("semimonthly", "2026-12-02", "2026-12-15"), false);
  assert.equal(isPeriodAligned("semimonthly", "2026-12-16", "2026-12-30"), false);
  assert.equal(isPeriodAligned("semimonthly", "2026-12-16", "2027-01-15"), false);
});

test("period end before start is always rejected", () => {
  for (const frequency of ["weekly", "biweekly", "semimonthly", "monthly"]) {
    assert.equal(isPeriodAligned(frequency, "2026-12-31", "2026-12-01"), false);
  }
});
