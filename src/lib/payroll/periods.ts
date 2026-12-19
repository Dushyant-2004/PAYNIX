import {
  BIWEEKLY_ANCHOR_DATE,
  type PayrollFrequency,
} from "@/lib/payroll/constants";

const DAY_MS = 86_400_000;

export function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  // Date.UTC maps years 0-99 to 1900-1999; reject unsupported years explicitly.
  if (year < 100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isValidIsoDate(value: string) {
  return parseIsoDate(value) !== null;
}

export function formatIsoDate(date: Date) {
  const year = date.getUTCFullYear().toString().padStart(4, "0");
  const month = (date.getUTCMonth() + 1).toString().padStart(2, "0");
  const day = date.getUTCDate().toString().padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(value: string, days: number) {
  const date = parseIsoDate(value);
  if (!date) throw new Error("Invalid ISO date.");
  return formatIsoDate(new Date(date.getTime() + days * DAY_MS));
}

export function daysBetween(start: string, end: string) {
  const startDate = parseIsoDate(start);
  const endDate = parseIsoDate(end);
  if (!startDate || !endDate) throw new Error("Invalid ISO date.");
  return Math.round((endDate.getTime() - startDate.getTime()) / DAY_MS);
}

function lastDayOfMonth(year: number, monthIndex: number) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Validates that a period matches its payroll frequency's calendar anchor,
 * not merely its duration.
 *
 * - weekly: Monday through Sunday
 * - biweekly: Monday through the following Sunday, aligned to a fixed Monday anchor
 * - semimonthly: 1–15 or 16–last day of the same month
 * - monthly: first through last day of the same month
 */
export function isPeriodAligned(
  frequency: PayrollFrequency,
  periodStart: string,
  periodEnd: string,
) {
  const start = parseIsoDate(periodStart);
  const end = parseIsoDate(periodEnd);
  if (!start || !end || end.getTime() < start.getTime()) return false;

  switch (frequency) {
    case "weekly":
      return start.getUTCDay() === 1 && daysBetween(periodStart, periodEnd) === 6;
    case "biweekly":
      return (
        start.getUTCDay() === 1 &&
        daysBetween(periodStart, periodEnd) === 13 &&
        daysBetween(BIWEEKLY_ANCHOR_DATE, periodStart) % 14 === 0
      );
    case "semimonthly": {
      if (
        start.getUTCFullYear() !== end.getUTCFullYear() ||
        start.getUTCMonth() !== end.getUTCMonth()
      ) {
        return false;
      }
      const startDay = start.getUTCDate();
      const endDay = end.getUTCDate();
      const last = lastDayOfMonth(start.getUTCFullYear(), start.getUTCMonth());
      return (startDay === 1 && endDay === 15) || (startDay === 16 && endDay === last);
    }
    case "monthly":
      return (
        start.getUTCDate() === 1 &&
        start.getUTCFullYear() === end.getUTCFullYear() &&
        start.getUTCMonth() === end.getUTCMonth() &&
        end.getUTCDate() === lastDayOfMonth(start.getUTCFullYear(), start.getUTCMonth())
      );
  }
}
