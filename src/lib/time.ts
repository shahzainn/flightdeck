/**
 * Timezone-correct helpers for a school operating in a single local timezone.
 *
 * All instants are stored in the database as UTC `timestamptz`. Everything the
 * user sees — the timeline, slot searches, session templates — is expressed in
 * the school's local wall-clock time. These helpers convert between the two
 * without pulling in a date library, and they stay correct across DST because
 * the offset is resolved via `Intl` for the specific instant in question.
 */

export const MINUTES_IN_DAY = 1440;

export type ZonedParts = {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  minutes: number; // minutes from local midnight
  dayOfWeek: number; // 0 = Sunday … 6 = Saturday
};

const partsCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    partsCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Break an instant into the school's local calendar/clock fields. */
export function toZoned(date: Date, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  let hour = Number.parseInt(get("hour"), 10);
  // Some ICU versions emit "24" for midnight under hour12:false.
  if (hour === 24) hour = 0;
  return {
    year: Number.parseInt(get("year"), 10),
    month: Number.parseInt(get("month"), 10),
    day: Number.parseInt(get("day"), 10),
    minutes: hour * 60 + Number.parseInt(get("minute"), 10),
    dayOfWeek: WEEKDAY_INDEX[get("weekday")] ?? 0,
  };
}

/** Offset of `timeZone` from UTC, in milliseconds, at the given instant. */
function offsetMs(date: Date, timeZone: string): number {
  const p = toZoned(date, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    Math.floor(p.minutes / 60),
    p.minutes % 60,
    date.getUTCSeconds(),
  );
  return asUtc - date.getTime();
}

/**
 * Build the UTC instant for a local wall-clock time in the school's timezone.
 * Two passes settle the DST edge cases where the naive offset guess is wrong.
 */
export function fromZoned(
  year: number,
  month: number,
  day: number,
  minutes: number,
  timeZone: string,
): Date {
  const naive = Date.UTC(
    year,
    month - 1,
    day,
    Math.floor(minutes / 60),
    minutes % 60,
  );
  let guess = new Date(naive - offsetMs(new Date(naive), timeZone));
  guess = new Date(naive - offsetMs(guess, timeZone));
  return guess;
}

/** "2026-08-14" -> {year, month, day} */
export function parseISODate(iso: string) {
  const [y, m, d] = iso.split("-").map((v) => Number.parseInt(v, 10));
  return { year: y, month: m, day: d };
}

export function toISODate(parts: {
  year: number;
  month: number;
  day: number;
}): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(
    parts.day,
  ).padStart(2, "0")}`;
}

/** Local calendar date of an instant, as an ISO date string. */
export function isoDateInZone(date: Date, timeZone: string): string {
  return toISODate(toZoned(date, timeZone));
}

/** Start of the local day, as a UTC instant. */
export function startOfDayInZone(isoDate: string, timeZone: string): Date {
  const { year, month, day } = parseISODate(isoDate);
  return fromZoned(year, month, day, 0, timeZone);
}

export function endOfDayInZone(isoDate: string, timeZone: string): Date {
  const { year, month, day } = parseISODate(isoDate);
  return fromZoned(year, month, day + 1, 0, timeZone);
}

/** Instant for a local date + minutes-from-midnight. */
export function instantAt(
  isoDate: string,
  minutes: number,
  timeZone: string,
): Date {
  const { year, month, day } = parseISODate(isoDate);
  return fromZoned(year, month, day, minutes, timeZone);
}

/** Day-of-week (0=Sun) for an ISO date, independent of timezone. */
export function dayOfWeekForISO(isoDate: string): number {
  const { year, month, day } = parseISODate(isoDate);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addDaysISO(isoDate: string, days: number): string {
  const { year, month, day } = parseISODate(isoDate);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return toISODate({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

export function daysBetweenISO(a: string, b: string): number {
  const pa = parseISODate(a);
  const pb = parseISODate(b);
  const da = Date.UTC(pa.year, pa.month - 1, pa.day);
  const db = Date.UTC(pb.year, pb.month - 1, pb.day);
  return Math.round((db - da) / 86_400_000);
}

/* ------------------------------ formatting ------------------------------- */

/** 555 -> "09:15" */
export function formatMinutes(minutes: number): string {
  const m = ((minutes % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(
    m % 60,
  ).padStart(2, "0")}`;
}

/** "09:15" -> 555 */
export function parseMinutes(value: string): number {
  const [h, m] = value.split(":").map((v) => Number.parseInt(v, 10));
  return (h || 0) * 60 + (m || 0);
}

/** 90 -> "1h 30m" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function timeInZone(date: Date, timeZone: string): string {
  return formatMinutes(toZoned(date, timeZone).minutes);
}

const DAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function dayName(dow: number, short = false): string {
  return (short ? DAY_SHORT : DAY_LONG)[dow] ?? "";
}

/** "2026-08-14" -> "Fri 14 Aug 2026" */
export function formatISODate(isoDate: string, withYear = true): string {
  const { year, month, day } = parseISODate(isoDate);
  const dow = dayOfWeekForISO(isoDate);
  return `${DAY_SHORT[dow]} ${day} ${MONTH_SHORT[month - 1]}${
    withYear ? ` ${year}` : ""
  }`;
}

/** "2026-08-14" -> "14 Aug" */
export function formatISODateShort(isoDate: string): string {
  const { month, day } = parseISODate(isoDate);
  return `${day} ${MONTH_SHORT[month - 1]}`;
}

export function isWeekend(dow: number): boolean {
  return dow === 0 || dow === 6;
}

/** Rounds a minute value down to the nearest slot boundary. */
export function snapDown(minutes: number, granularity: number): number {
  return Math.floor(minutes / granularity) * granularity;
}

export function snapUp(minutes: number, granularity: number): number {
  return Math.ceil(minutes / granularity) * granularity;
}

/** Relative label for dates near today: "Today", "Tomorrow", or the date. */
export function relativeDayLabel(isoDate: string, todayISO: string): string {
  const diff = daysBetweenISO(todayISO, isoDate);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return formatISODate(isoDate);
}
