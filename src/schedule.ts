// Pure scheduling logic: no DOM, no storage, so it can be unit-tested with node:test.
import { isISODate, isSchoolDay } from "./dates.js";

export const DAY_START = 7 * 60; // 7:00 AM, in minutes after midnight
export const DAY_END = 17 * 60; // 5:00 PM
export const SLOT = 15; // minutes per grid row
export const SLOT_COUNT = (DAY_END - DAY_START) / SLOT;

export const DURATIONS = [15, 30, 60] as const;
export type Duration = (typeof DURATIONS)[number];

export const COLORS = ["pink", "lavender", "mint", "peach", "sky", "butter"] as const;
export type Color = (typeof COLORS)[number];

export interface Lesson {
  id: string;
  title: string;
  notes: string;
  date: string; // "YYYY-MM-DD", a school day (Mon–Fri)
  start: number; // minutes after midnight, on a SLOT boundary
  duration: Duration;
  color: Color;
}

/** Where a lesson would go: the fields that decide whether it fits. */
export type Placement = Pick<Lesson, "date" | "start" | "duration">;

export const isDuration = (value: unknown): value is Duration => DURATIONS.includes(value as Duration);
export const isColor = (value: unknown): value is Color => COLORS.includes(value as Color);

/** Grid row index (0-based) for a start time. */
export const slotOf = (minutes: number): number => (minutes - DAY_START) / SLOT;

/** Start time for a grid row index. */
export const timeOfSlot = (slot: number): number => DAY_START + slot * SLOT;

/** Rounds a time to the nearest slot boundary and keeps it inside the day. */
export function snapToSlot(minutes: number): number {
  const snapped = Math.round((minutes - DAY_START) / SLOT) * SLOT + DAY_START;
  return Math.min(Math.max(snapped, DAY_START), DAY_END - SLOT);
}

/** True when two placements share the same date and their time ranges intersect. */
export function overlaps(a: Placement, b: Placement): boolean {
  return a.date === b.date && a.start < b.start + b.duration && b.start < a.start + a.duration;
}

/**
 * True when `placement` is on a school day (Mon–Fri), inside the school hours, on a slot boundary, and doesn't overlap any
 * lesson in `lessons` other than the one with `ignoreId` (the lesson being moved).
 */
export function canPlace(placement: Placement, lessons: readonly Lesson[], ignoreId?: string): boolean {
  const { date, start, duration } = placement;
  if (!isISODate(date) || !isSchoolDay(date)) return false;
  if ((start - DAY_START) % SLOT !== 0) return false;
  if (start < DAY_START || start + duration > DAY_END) return false;
  return lessons.every((other) => other.id === ignoreId || !overlaps(placement, other));
}

/** "7:00", "12:45", "1:30" — 12-hour clock without the AM/PM suffix. */
export function formatTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const h12 = ((h24 + 11) % 12) + 1;
  const m = minutes % 60;
  return `${h12}:${String(m).padStart(2, "0")}`;
}

/** "8:00 AM", "12:30 PM". */
export function formatTimeWithPeriod(minutes: number): string {
  return `${formatTime(minutes)} ${minutes < 12 * 60 ? "AM" : "PM"}`;
}

/** "9:15 – 9:45" for a lesson's time range. */
export const timeRange = (start: number, duration: number): string =>
  `${formatTime(start)} – ${formatTime(start + duration)}`;

/** "15 min", "30 min", "1 hr". */
export const durationLabel = (duration: number): string => (duration >= 60 ? `${duration / 60} hr` : `${duration} min`);
