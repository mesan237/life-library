// Local calendar dates (M2 spec, "Time zone"): a day is the user's day, in their
// IANA time zone, as a "YYYY-MM-DD" string. Node includes full time-zone data.

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The date it is at `now` in `timeZone` (UTC when null), as YYYY-MM-DD. */
export function localDate(now: Date, timeZone: string | null): string {
  const zone = timeZone ?? "UTC";
  let format = formatters.get(zone);
  if (!format) {
    // en-CA formats dates as YYYY-MM-DD.
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(zone, format);
  }
  return format.format(now);
}

const toUtc = (date: string) =>
  Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));

/** The date `days` days after `date` (before, when negative). */
export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** ISO weekday of a date: 1 Monday … 7 Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(toUtc(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** True when the zone is one Intl knows (an IANA name, or UTC). */
export function isTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The zones offered in Settings: UTC, then every IANA zone Intl lists. */
export const TIME_ZONES: readonly string[] = ["UTC", ...Intl.supportedValuesOf("timeZone")];

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

/** Minutes after local midnight at `now` in `timeZone` (UTC when null): 0 to 1439. */
export function localMinutes(now: Date, timeZone: string | null): number {
  const zone = timeZone ?? "UTC";
  let format = clockFormatters.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clockFormatters.set(zone, format);
  }
  const parts = format.formatToParts(now);
  const part = (type: "hour" | "minute") => Number(parts.find((p) => p.type === type)?.value);
  return part("hour") * 60 + part("minute");
}
