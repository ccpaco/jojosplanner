// Converts lessons saved by the first build (localStorage, weekday 0–4, no date) into dated lessons.
import { addDays } from "./dates.js";
import { isColor, isDuration, type Lesson } from "./schedule.js";

export const LEGACY_KEY = "jojosplanner.lessons.v1";

/** Keeps well-formed old lessons and puts each on its weekday of the week starting `monday`. */
export function convertLegacy(data: unknown, monday: string): Lesson[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (l) =>
        typeof l === "object" &&
        l !== null &&
        typeof l.id === "string" &&
        typeof l.title === "string" &&
        Number.isInteger(l.day) &&
        l.day >= 0 &&
        l.day <= 4 &&
        Number.isInteger(l.start) &&
        isDuration(l.duration) &&
        isColor(l.color),
    )
    .map((l) => ({
      id: l.id,
      title: l.title,
      notes: typeof l.notes === "string" ? l.notes : "",
      date: addDays(monday, l.day),
      start: l.start,
      duration: l.duration,
      color: l.color,
    }));
}
