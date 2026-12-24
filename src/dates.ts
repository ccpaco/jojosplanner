// Calendar helpers on local date strings ("YYYY-MM-DD"). Arithmetic runs in UTC so a
// daylight-saving change never makes a day 23 or 25 hours long. Pure: unit-tested with node:test.

const DAY_MS = 86_400_000;
const pad = (n: number): string => String(n).padStart(2, "0");

/** Today's local date. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const toUtc = (date: string): Date => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const fromUtc = (d: Date): string => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30). */
export function isISODate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(toUtc(value)) === value;
}

export const addDays = (date: string, days: number): string => fromUtc(new Date(toUtc(date).getTime() + days * DAY_MS));

/** 0 = Monday … 6 = Sunday. */
export const weekday = (date: string): number => (toUtc(date).getUTCDay() + 6) % 7;

export const isSchoolDay = (date: string): boolean => weekday(date) < 5;

/** The Monday on or before `date`. */
export const startOfWeek = (date: string): string => addDays(date, -weekday(date));

/** Monday–Friday of the week that starts on `monday`. */
export const schoolWeek = (monday: string): string[] => [0, 1, 2, 3, 4].map((i) => addDays(monday, i));

/** The week to open by default: this week on school days, the coming week on a weekend. */
export const defaultWeek = (on: string): string => startOfWeek(isSchoolDay(on) ? on : addDays(on, 7));

/** First day of a month; `month` is 1–12. */
export const firstOfMonth = (year: number, month: number): string => `${year}-${pad(month)}-01`;

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Moves a {year, month} by `delta` months. */
export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Whole Monday-to-Sunday weeks that cover a month, as rows of seven dates. */
export function monthGrid(year: number, month: number): string[][] {
  const first = firstOfMonth(year, month);
  const last = `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`;
  const weeks: string[][] = [];
  for (let monday = startOfWeek(first); monday <= last; monday = addDays(monday, 7)) {
    weeks.push([0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i)));
  }
  return weeks;
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
const monthDay = fmt({ month: "short", day: "numeric" });
const monthYear = fmt({ month: "long", year: "numeric" });
const fullDate = fmt({ weekday: "long", month: "long", day: "numeric", year: "numeric" });
const shortWeekday = fmt({ weekday: "short" });
const mediumFmt = fmt({ weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** "Dec 21" */
export const shortDate = (date: string): string => monthDay.format(toUtc(date));
/** "Thursday, December 24, 2026" */
export const longDate = (date: string): string => fullDate.format(toUtc(date));
/** "Thu, Dec 24, 2026" */
export const mediumDate = (date: string): string => mediumFmt.format(toUtc(date));
/** "Thu" */
export const weekdayShort = (date: string): string => shortWeekday.format(toUtc(date));
/** "December 2026" */
export const monthLabel = (year: number, month: number): string => monthYear.format(toUtc(firstOfMonth(year, month)));
/** "December" */
export const monthName = (month: number): string => fmt({ month: "long" }).format(toUtc(firstOfMonth(2000, month)));

/** "Dec 21 – 25, 2026", "Dec 28, 2026 – Jan 1, 2027", "Mar 30 – Apr 3, 2026". */
export function weekLabel(monday: string): string {
  const friday = addDays(monday, 4);
  const [y1, m1] = monday.split("-");
  const [y2, m2, d2] = friday.split("-");
  if (y1 !== y2) return `${shortDate(monday)}, ${y1} – ${shortDate(friday)}, ${y2}`;
  if (m1 !== m2) return `${shortDate(monday)} – ${shortDate(friday)}, ${y2}`;
  return `${shortDate(monday)} – ${Number(d2)}, ${y2}`;
}

/**
 * Where a keypress moves the focused day in a calendar grid, or null for keys it doesn't handle:
 * arrows (a day / a week), Home/End (start/end of the Mon–Sun week), PageUp/PageDown (a month, or a
 * year with Shift), keeping the day of the month where it can (Jan 31 → Feb 28).
 */
export function dateForKey(date: string, key: string, shift = false): string | null {
  const [y, m, d] = date.split("-").map(Number);
  const sameDayIn = (months: number): string => {
    const target = addMonths(y, m, months);
    return `${target.year}-${pad(target.month)}-${pad(Math.min(d, daysInMonth(target.year, target.month)))}`;
  };
  switch (key) {
    case "ArrowLeft":
      return addDays(date, -1);
    case "ArrowRight":
      return addDays(date, 1);
    case "ArrowUp":
      return addDays(date, -7);
    case "ArrowDown":
      return addDays(date, 7);
    case "Home":
      return startOfWeek(date);
    case "End":
      return addDays(startOfWeek(date), 6);
    case "PageUp":
      return sameDayIn(shift ? -12 : -1);
    case "PageDown":
      return sameDayIn(shift ? 12 : 1);
    default:
      return null;
  }
}

/** Local date and time as "YYYY-MM-DDTHH:mm:ss.sss": sorts as text and starts with today()'s format. */
export function nowStamp(): string {
  const d = new Date();
  return `${today()}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, "0")}`;
}
