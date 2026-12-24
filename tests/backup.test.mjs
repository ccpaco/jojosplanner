import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_BACKUP_BYTES, MAX_ERRORS, MAX_LESSONS, NOTES_MAX, TITLE_MAX, backupFileName, createBackup, parseBackup, serializeBackup } from "../js/backup.js";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const STAMP = "2026-12-24T15:30:00.000";
// 2026-12-21 is a Monday.
const sample = () => [
  { id: uuid(1), title: "Reading circle", notes: "", date: "2026-12-21", start: 420, duration: 30, color: "pink" },
  { id: uuid(2), title: "Math: fractions", notes: "p. 12\nBring counters", date: "2026-12-23", start: 600, duration: 60, color: "lavender" },
  { id: uuid(3), title: "Spelling quiz", notes: "", date: "2026-12-23", start: 570, duration: 15, color: "peach" },
];
const fileWith = (lessons, extra = {}) => JSON.stringify({ app: "JojosPlanner", format: 1, exportedAt: STAMP, data: { lessons }, ...extra });
const errorsOf = (text) => {
  const result = parseBackup(text);
  assert.equal(result.ok, false, "expected the file to be rejected");
  return result.errors;
};

test("a backup round-trips and comes back sorted by date and time", () => {
  const text = serializeBackup(createBackup(sample(), STAMP));
  const result = parseBackup(text);
  assert.equal(result.ok, true);
  assert.deepEqual(result.backup.data.lessons.map((l) => l.title), ["Reading circle", "Spelling quiz", "Math: fractions"]);
  assert.deepEqual(result.counts, { lessons: 3, from: "2026-12-21", to: "2026-12-23" });
  assert.equal(result.backup.exportedAt, STAMP);
});

test("an empty planner backs up and restores", () => {
  const result = parseBackup(serializeBackup(createBackup([], STAMP)));
  assert.equal(result.ok, true);
  assert.deepEqual(result.counts, { lessons: 0, from: null, to: null });
});

test("createBackup copies records so later edits don't change the backup", () => {
  const lessons = sample();
  const backup = createBackup(lessons, STAMP);
  lessons[0].title = "Changed";
  assert.equal(backup.data.lessons.find((l) => l.id === uuid(1)).title, "Reading circle");
});

test("backupFileName", () => {
  assert.equal(backupFileName(STAMP), "jojosplanner-backup-2026-12-24.json");
  assert.equal(backupFileName(STAMP, "before-restore"), "jojosplanner-before-restore-2026-12-24.json");
  assert.throws(() => backupFileName(STAMP, "../evil"));
  assert.throws(() => backupFileName("not a date"));
});

test("rejects files that aren't JojosPlanner backups", () => {
  assert.match(errorsOf("")[0], /empty/);
  assert.match(errorsOf("{not json")[0], /valid JSON/);
  assert.match(errorsOf("[]")[0], /isn't a JojosPlanner backup/);
  assert.match(errorsOf(JSON.stringify({ app: "BudgetBrotha", format: 2, exportedAt: STAMP, data: {} }))[0], /isn't a JojosPlanner backup/);
  assert.match(errorsOf(fileWith(sample(), { format: 2 }))[0], /newer version/);
  assert.match(errorsOf(fileWith(sample(), { format: "1" }))[0], /format/);
  assert.match(errorsOf("x".repeat(MAX_BACKUP_BYTES + 1))[0], /too large/);
});

test("rejects prototype-pollution keys anywhere in the file", () => {
  for (const key of ["__proto__", "constructor", "prototype"]) {
    const text = fileWith(sample()).replace('"title":"Reading circle"', `"title":"Reading circle","${key}":{"polluted":true}`);
    assert.match(errorsOf(text)[0], /isn't allowed/);
  }
  assert.equal({}.polluted, undefined);
});

test("rejects bad field values and never echoes file contents", () => {
  const secret = "SECRET-VALUE";
  const bad = [
    [{ id: "short" }, /lessons\[0\]\.id/],
    [{ title: "" }, /lessons\[0\]\.title/],
    [{ title: "x".repeat(TITLE_MAX + 1) }, /lessons\[0\]\.title/],
    [{ title: `${secret}\u202E` }, /text-direction/],
    [{ notes: "x".repeat(NOTES_MAX + 1) }, /lessons\[0\]\.notes/],
    [{ date: "2026-12-26" }, /school day/],
    [{ date: "2026-02-30" }, /school day/],
    [{ date: secret }, /school day/],
    [{ start: 425 }, /15-minute/],
    [{ start: 360 }, /15-minute/],
    [{ start: 1005, duration: 30 }, /past 5:00 PM/], // 4:45 PM + 30 min
    [{ duration: 45 }, /15, 30 or 60/],
    [{ color: "neon" }, /pink, lavender/],
  ];
  for (const [change, pattern] of bad) {
    const lessons = sample();
    Object.assign(lessons[0], change);
    const errors = errorsOf(fileWith(lessons));
    assert.match(errors.join("\n"), pattern, JSON.stringify(change));
    assert.doesNotMatch(errors.join("\n"), new RegExp(secret));
  }
});

test("rejects missing fields, duplicates and overlapping lessons", () => {
  const lessons = sample();
  delete lessons[0].color;
  assert.match(errorsOf(fileWith(lessons)).join(), /lessons\[0\]\.color: is missing/);

  const dup = sample();
  dup[1].id = dup[0].id.toUpperCase();
  assert.match(errorsOf(fileWith(dup)).join(), /duplicates/);

  const overlap = sample();
  overlap[2].start = 615; // inside Math 10:00–11:00 on the same day
  assert.match(errorsOf(fileWith(overlap)).join(), /overlaps/);

  assert.match(errorsOf(fileWith(sample(), { exportedAt: "yesterday" })).join(), /exportedAt/);
  assert.match(errorsOf(JSON.stringify({ app: "JojosPlanner", format: 1, exportedAt: STAMP, data: { lessons: "nope" } })).join(), /must be a list/);
  assert.match(errorsOf(fileWith([null])).join(), /must be an object/);
});

test("drops unknown fields and caps the error list", () => {
  const lessons = sample();
  lessons[0].sneaky = "<img src=x onerror=alert(1)>";
  const result = parseBackup(fileWith(lessons));
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.backup.data.lessons[0], "sneaky"), false);

  const many = Array.from({ length: 50 }, (_, i) => ({ id: uuid(100 + i), title: "", notes: "", date: "2026-12-21", start: 420, duration: 15, color: "pink" }));
  const errors = errorsOf(fileWith(many));
  assert.equal(errors.length, MAX_ERRORS + 1);
  assert.match(errors.at(-1), /more problems/);
});

test("rejects more than MAX_LESSONS lessons before reading them", () => {
  const text = `{"app":"JojosPlanner","format":1,"exportedAt":"${STAMP}","data":{"lessons":[${Array(MAX_LESSONS + 1).fill("0").join(",")}]}}`;
  assert.match(errorsOf(text)[0], /more than/);
});
