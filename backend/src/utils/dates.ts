import { env } from "../config/env.js";

/** Offset (ms) of `timeZone` from UTC at the given instant, e.g. +19 800 000 for Asia/Kolkata. */
function zoneOffsetMs(instant: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant at which calendar day `date` (YYYY-MM-DD) begins in the office time zone. */
export function officeDayStart(date: string, timeZone = env.OFFICE_TIMEZONE) {
  const [y, m, d] = date.split("-").map(Number);
  const midnightUtc = Date.UTC(y, m - 1, d);
  // Two passes so days on which a DST change happens resolve to the correct offset.
  const first = midnightUtc - zoneOffsetMs(midnightUtc, timeZone);
  return new Date(midnightUtc - zoneOffsetMs(first, timeZone));
}

/** The UTC instant at which the day AFTER `date` begins in the office time zone (use as an exclusive upper bound). */
export function officeNextDayStart(date: string, timeZone = env.OFFICE_TIMEZONE) {
  const [y, m, d] = date.split("-").map(Number);
  return officeDayStart(new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10), timeZone);
}

/** Prisma filter for timestamps that fall on the given office-local calendar days (both bounds optional). */
export function officeDateRange(dateFrom?: string, dateTo?: string) {
  if (!dateFrom && !dateTo) return undefined;
  return { ...(dateFrom ? { gte: officeDayStart(dateFrom) } : {}), ...(dateTo ? { lt: officeNextDayStart(dateTo) } : {}) };
}
