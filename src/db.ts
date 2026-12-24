// IndexedDB storage through Dexie. Lessons are indexed by date so a week, month or year is one range query.
import Dexie, { type EntityTable } from "dexie";
import { defaultWeek, today } from "./dates.js";
import { LEGACY_KEY, convertLegacy } from "./legacy.js";
import type { Lesson } from "./schedule.js";

export const db = new Dexie("JojosPlanner") as Dexie & {
  lessons: EntityTable<Lesson, "id">;
};

// Only indexed fields are listed here. Keep this list small: everything else stays free to change.
db.version(1).stores({
  lessons: "id, date",
});

export const newId = (): string => crypto.randomUUID();

/** Lessons from `from` to `to` inclusive ("YYYY-MM-DD"), in date then time order. */
export async function lessonsBetween(from: string, to: string): Promise<Lesson[]> {
  const lessons = await db.lessons.where("date").between(from, to, true, true).toArray();
  return lessons.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

export const lessonsOn = (date: string): Promise<Lesson[]> => lessonsBetween(date, date);

export const saveLesson = (lesson: Lesson): Promise<string> => db.lessons.put(lesson);

export const deleteLessons = (ids: string[]): Promise<void> => db.lessons.bulkDelete(ids);

export const restoreLessons = (lessons: Lesson[]): Promise<string> => db.lessons.bulkPut(lessons);

/** Moves lessons saved by the first (localStorage) build into IndexedDB once, on the current week. */
export async function migrateLegacyStorage(): Promise<number> {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (raw === null) return 0;
  let lessons: Lesson[] = [];
  try {
    lessons = convertLegacy(JSON.parse(raw), defaultWeek(today()));
  } catch {
    // Unreadable old data: nothing to move.
  }
  if (lessons.length) await db.lessons.bulkPut(lessons);
  localStorage.removeItem(LEGACY_KEY);
  return lessons.length;
}

/** Every lesson, for a backup. */
export const exportLessons = (): Promise<Lesson[]> => db.lessons.toArray();

export const lessonCount = (): Promise<number> => db.lessons.count();

/**
 * Restore: swaps all lessons for the backup's in one read-write transaction. If anything fails (a quota
 * error, a duplicate key) Dexie aborts the whole transaction, so the existing lessons are left untouched.
 */
export async function replaceAllLessons(lessons: Lesson[]): Promise<void> {
  await db.transaction("rw", db.lessons, async () => {
    await db.lessons.clear();
    await db.lessons.bulkAdd(lessons);
  });
}
