// Which period is on screen, kept in the URL hash so reload and Back keep Josie's place. Pure: unit-tested.
import { addDays, addMonths, defaultWeek, firstOfMonth, isISODate, isSchoolDay, monthLabel, schoolWeek, startOfWeek, weekLabel } from "./dates.js";

export type ViewKind = "week" | "month" | "year";
export type View =
  | { kind: "week"; monday: string }
  | { kind: "month"; year: number; month: number }
  | { kind: "year"; year: number };

const pad = (n: number): string => String(n).padStart(2, "0");
const yearOf = (date: string): number => Number(date.slice(0, 4));
const monthOf = (date: string): number => Number(date.slice(5, 7));

/** Reads "#/week/2026-12-21", "#/month/2026-12" or "#/year/2026". Anything else opens the default week. */
export function parseRoute(hash: string, today: string): View {
  const [kind = "", value = ""] = hash.replace(/^#\/?/, "").split("/");
  if (kind === "month") {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    const month = match ? Number(match[2]) : 0;
    if (match && month >= 1 && month <= 12) return { kind: "month", year: Number(match[1]), month };
    return { kind: "month", year: yearOf(today), month: monthOf(today) };
  }
  if (kind === "year") {
    return { kind: "year", year: /^\d{4}$/.test(value) ? Number(value) : yearOf(today) };
  }
  if (kind === "week" && isISODate(value)) return { kind: "week", monday: startOfWeek(value) };
  return { kind: "week", monday: defaultWeek(today) };
}

export function routeHash(view: View): string {
  switch (view.kind) {
    case "week":
      return `#/week/${view.monday}`;
    case "month":
      return `#/month/${view.year}-${pad(view.month)}`;
    case "year":
      return `#/year/${view.year}`;
  }
}

/** The previous (-1) or next (+1) week, month or year. */
export function step(view: View, delta: number): View {
  switch (view.kind) {
    case "week":
      return { kind: "week", monday: addDays(view.monday, 7 * delta) };
    case "month":
      return { kind: "month", ...addMonths(view.year, view.month, delta) };
    case "year":
      return { kind: "year", year: view.year + delta };
  }
}

/** "Dec 21 – 25, 2026", "December 2026" or "2026". */
export function periodLabel(view: View): string {
  switch (view.kind) {
    case "week":
      return weekLabel(view.monday);
    case "month":
      return monthLabel(view.year, view.month);
    case "year":
      return String(view.year);
  }
}

/** The first school-day week of a month (the week holding its first weekday). */
export function firstWeekOfMonth(year: number, month: number): string {
  let day = firstOfMonth(year, month);
  while (!isSchoolDay(day)) day = addDays(day, 1);
  return startOfWeek(day);
}

/**
 * Switches view kind while staying near the same time: week → its month/year, month → its year, and when
 * zooming in, today's week/month if it falls inside, otherwise the start of the period.
 */
export function switchTo(kind: ViewKind, view: View, today: string): View {
  const year = view.kind === "week" ? yearOf(view.monday) : view.year;
  const month = view.kind === "week" ? monthOf(view.monday) : view.kind === "month" ? view.month : 0;
  const todayInView = yearOf(today) === year && (month === 0 || monthOf(today) === month);

  if (kind === "year") return { kind: "year", year };
  if (kind === "month") {
    if (view.kind === "year") return { kind: "month", year, month: todayInView ? monthOf(today) : 1 };
    return { kind: "month", year, month };
  }
  if (view.kind === "week") return view;
  if (todayInView) return { kind: "week", monday: defaultWeek(today) };
  return { kind: "week", monday: firstWeekOfMonth(year, month || 1) };
}

/** The `kind` view that contains `date` (a weekend date opens the coming school week). */
export function viewContaining(kind: ViewKind, date: string): View {
  if (kind === "year") return { kind: "year", year: yearOf(date) };
  if (kind === "month") return { kind: "month", year: yearOf(date), month: monthOf(date) };
  return { kind: "week", monday: defaultWeek(date) };
}

/** A date inside the view, used as the picker's starting point. */
export function anchorDate(view: View, today: string): string {
  if (view.kind === "week") return schoolWeek(view.monday).includes(today) ? today : view.monday;
  const prefix = view.kind === "month" ? `${view.year}-${pad(view.month)}` : String(view.year);
  if (today.startsWith(prefix)) return today;
  return view.kind === "month" ? firstOfMonth(view.year, view.month) : `${view.year}-01-01`;
}
