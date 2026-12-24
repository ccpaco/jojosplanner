// Backup file format and the validator for restoring one. Pure and Dexie-free so it is unit-tested with `npm test`.
// A backup file is untrusted input (it may have been edited or come from someone else): see the backup
// addendum in features/jojosplanner-v1-plan.md. Same approach as BudgetBrotha's backup.ts.
import { isSchoolDay } from "./dates.js";
import { DAY_END, DAY_START, SLOT, isColor, isDuration, overlaps, type Lesson } from "./schedule.js";

export const BACKUP_APP = "JojosPlanner";
export const BACKUP_FORMAT = 1;
// 50,000 lessons (decades of school days) are about 9 MB as compact JSON.
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
export const MAX_LESSONS = 50_000;
// Match the maxlength of the lesson form's fields, so the app never creates data its own restore would refuse.
export const TITLE_MAX = 80;
export const NOTES_MAX = 500;
// Errors listed before the rest are summarised as "…and N more problems."
export const MAX_ERRORS = 20;

export interface BackupData {
  lessons: Lesson[];
}

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: string;
  data: BackupData;
}

export interface BackupCounts {
  lessons: number;
  /** First and last lesson dates, or null for an empty backup. */
  from: string | null;
  to: string | null;
}

export type BackupResult = { ok: true; backup: BackupFile; counts: BackupCounts } | { ok: false; errors: string[] };

const byDateAndTime = (a: Lesson, b: Lesson): number => a.date.localeCompare(b.date) || a.start - b.start;

/** Wraps the current lessons in the file format. Never fails: export must work even if stored data is odd. */
export function createBackup(lessons: readonly Lesson[], exportedAt: string): BackupFile {
  const copy = Array.isArray(lessons) ? lessons.map((l) => (l !== null && typeof l === "object" ? { ...l } : l)) : [];
  return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt, data: { lessons: copy.sort(byDateAndTime) } };
}

/** The JSON text written to the file. Compact (no indentation) to keep years of lessons small. */
export const serializeBackup = (backup: BackupFile): string => JSON.stringify(backup);

/** "jojosplanner-backup-2026-12-24.json", or with prefix "before-restore": "jojosplanner-before-restore-2026-12-24.json". */
export function backupFileName(exportedAt: string, prefix = "backup"): string {
  if (!/^[a-z-]+$/.test(prefix)) throw new Error("Backup file name prefix may only contain a-z and '-'.");
  const date = String(exportedAt).slice(0, 10);
  if (!isDate(date)) throw new Error("Backup file name needs a YYYY-MM-DD date.");
  return `jojosplanner-${prefix}-${date}.json`;
}

/** Summary shown in the restore preview. */
export function countLessons(lessons: readonly Lesson[]): BackupCounts {
  if (lessons.length === 0) return { lessons: 0, from: null, to: null };
  const dates = lessons.map((l) => l.date).sort();
  return { lessons: lessons.length, from: dates[0], to: dates[dates.length - 1] };
}

// ---------------------------------------------------------------------------------------------------------------
// Value checks. Each takes an unknown value and says whether it is allowed.

// randomUUID ids, plus the base-36 fallback ids the very first build could make without crypto.randomUUID.
const ID = /^[A-Za-z0-9-]{8,64}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const STAMP = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z?$/;
// C0 controls except tab and newline (notes are multi-line), DEL, and bidi embedding/override/isolate controls.
// Written as escapes: invisible characters in source are themselves a review hazard ("Trojan Source").
const BAD_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

function isDate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DATE.exec(v);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return false;
  return day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const isSchoolDate = (v: unknown): v is string => isDate(v) && isSchoolDay(v);

function isStamp(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = STAMP.exec(v);
  return !!m && isDate(m[1]) && Number(m[2]) < 24 && Number(m[3]) < 60 && Number(m[4]) < 60;
}

const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const isTitle = (v: unknown): v is string => typeof v === "string" && v.length <= TITLE_MAX && v.trim().length >= 1 && !BAD_CHARS.test(v);
const isNotes = (v: unknown): v is string => typeof v === "string" && v.length <= NOTES_MAX && !BAD_CHARS.test(v);
const isStart = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= DAY_START && (v as number) < DAY_END && ((v as number) - DAY_START) % SLOT === 0;

// Fixed reasons. Error messages never include values from the file, only a location and one of these.
const R = {
  missing: "is missing",
  id: "must be an id of 8 to 64 letters, digits or dashes",
  title: `must be text of 1 to ${TITLE_MAX} characters without control or text-direction characters`,
  notes: `must be text of up to ${NOTES_MAX} characters without control or text-direction characters`,
  date: `must be a real school day (Monday to Friday) written YYYY-MM-DD, in the years ${MIN_YEAR} to ${MAX_YEAR}`,
  start: "must be a start time in minutes after midnight, on a 15-minute step between 7:00 AM and 5:00 PM",
  duration: "must be 15, 30 or 60",
  color: "must be one of pink, lavender, mint, peach, sky, butter",
  stamp: "must be a date and time written YYYY-MM-DDTHH:mm:ss",
  duplicate: "duplicates the id of an earlier lesson",
  notObject: "must be an object",
} as const;

class Problems {
  readonly list: string[] = [];
  total = 0;
  add(path: string, reason: string): void {
    this.total++;
    if (this.list.length < MAX_ERRORS) this.list.push(path ? `${path}: ${reason}` : reason);
  }
  result(): string[] {
    const extra = this.total - this.list.length;
    return extra > 0 ? [...this.list, `…and ${extra} more problem${extra === 1 ? "" : "s"}.`] : [...this.list];
  }
}

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// Reads one field of an untrusted record. Only own properties count, so nothing is read through the prototype.
function field<T>(rec: Obj, key: string, path: string, p: Problems, check: (v: unknown) => v is T, reason: string): T | undefined {
  if (!Object.hasOwn(rec, key)) {
    p.add(`${path}.${key}`, R.missing);
    return undefined;
  }
  const value = rec[key];
  if (check(value)) return value;
  p.add(`${path}.${key}`, reason);
  return undefined;
}

// Builds a brand-new lesson from checked values; unknown fields are dropped.
function readLesson(rec: Obj, path: string, p: Problems, ids: Set<string>): Lesson {
  const id = field(rec, "id", path, p, isId, R.id);
  if (id !== undefined) {
    if (ids.has(id.toLowerCase())) p.add(`${path}.id`, R.duplicate);
    else ids.add(id.toLowerCase());
  }
  const lesson = {
    id,
    title: field(rec, "title", path, p, isTitle, R.title),
    notes: field(rec, "notes", path, p, isNotes, R.notes),
    date: field(rec, "date", path, p, isSchoolDate, R.date),
    start: field(rec, "start", path, p, isStart, R.start),
    duration: field(rec, "duration", path, p, isDuration, R.duration),
    color: field(rec, "color", path, p, isColor, R.color),
  } as Lesson;
  if (lesson.start !== undefined && lesson.duration !== undefined && lesson.start + lesson.duration > DAY_END) {
    p.add(`${path}.duration`, "runs past 5:00 PM");
  }
  return lesson;
}

// Lessons on the same day can't overlap, as in the planner itself.
function checkOverlaps(lessons: Lesson[], p: Problems): void {
  const indexed = lessons.map((lesson, i) => ({ lesson, i })).sort((a, b) => byDateAndTime(a.lesson, b.lesson));
  for (let k = 1; k < indexed.length; k++) {
    const prev = indexed[k - 1];
    const cur = indexed[k];
    if (overlaps(prev.lesson, cur.lesson)) p.add(`lessons[${cur.i}]`, `overlaps lessons[${prev.i}] on the same day`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Parsing.

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
class ForbiddenKey extends Error {}

const fail = (...errors: string[]): BackupResult => ({ ok: false, errors });

/** Parses and validates the text of a backup file. Returns freshly built, allowlisted lessons or a list of errors. */
export function parseBackup(text: string): BackupResult {
  if (typeof text !== "string" || text.trim() === "") return fail("The file is empty.");
  if (text.length > MAX_BACKUP_BYTES) return fail("The file is too large to be a JojosPlanner backup.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text, (key, value) => {
      if (FORBIDDEN_KEYS.has(key)) throw new ForbiddenKey();
      return value;
    });
  } catch (e) {
    if (e instanceof ForbiddenKey) return fail("This file contains a field name that isn't allowed (__proto__, constructor or prototype).");
    return fail("This file isn't valid JSON.");
  }

  if (!isObject(parsed) || !Object.hasOwn(parsed, "app") || parsed.app !== BACKUP_APP) return fail("This isn't a JojosPlanner backup file.");
  const format = Object.hasOwn(parsed, "format") ? parsed.format : undefined;
  if (!Number.isSafeInteger(format) || (format as number) < 1) return fail("format: must be a whole number of 1 or more");
  if ((format as number) > BACKUP_FORMAT) return fail("This backup was made by a newer version of JojosPlanner. Update the app, then try again.");

  const p = new Problems();
  const exportedAt = Object.hasOwn(parsed, "exportedAt") ? parsed.exportedAt : undefined;
  if (!isStamp(exportedAt)) p.add("exportedAt", R.stamp);
  const data = Object.hasOwn(parsed, "data") ? parsed.data : undefined;
  if (!isObject(data)) {
    p.add("data", R.notObject);
    return fail(...p.result());
  }
  const rows = Object.hasOwn(data, "lessons") ? data.lessons : undefined;
  if (!Array.isArray(rows)) p.add("lessons", rows === undefined ? R.missing : "must be a list");
  else if (rows.length > MAX_LESSONS) p.add("lessons", `has more than ${MAX_LESSONS} lessons`);
  if (p.total > 0) return fail(...p.result());

  const ids = new Set<string>();
  const lessons: Lesson[] = [];
  (rows as unknown[]).forEach((row, i) => {
    const path = `lessons[${i}]`;
    if (!isObject(row)) p.add(path, R.notObject);
    else lessons.push(readLesson(row, path, p, ids));
  });
  if (p.total > 0) return fail(...p.result());
  checkOverlaps(lessons, p);
  if (p.total > 0) return fail(...p.result());

  return {
    ok: true,
    backup: { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: exportedAt as string, data: { lessons } },
    counts: countLessons(lessons),
  };
}
