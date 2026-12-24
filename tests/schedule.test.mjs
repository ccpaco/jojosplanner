import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAY_END, DAY_START, SLOT_COUNT, canPlace, durationLabel, formatTime, formatTimeWithPeriod, overlaps, slotOf, snapToSlot, timeOfSlot, timeRange,
} from "../js/schedule.js";

// 2026-12-21 is a Monday.
const MON = "2026-12-21", TUE = "2026-12-22", SAT = "2026-12-26";
const lesson = (id, date, start, duration) => ({ id, title: id, notes: "", date, start, duration, color: "pink" });
const nine = 9 * 60;

test("grid covers 7:00–17:00 in 15-minute slots", () => {
  assert.equal(SLOT_COUNT, 40);
  assert.equal(slotOf(DAY_START), 0);
  assert.equal(timeOfSlot(4), 8 * 60);
  assert.equal(slotOf(timeOfSlot(17)), 17);
});

test("snapToSlot rounds to the nearest quarter hour and stays inside the day", () => {
  assert.equal(snapToSlot(nine + 7), nine);
  assert.equal(snapToSlot(nine + 8), nine + 15);
  assert.equal(snapToSlot(DAY_START - 90), DAY_START);
  assert.equal(snapToSlot(DAY_END + 30), DAY_END - 15);
});

test("overlaps: same day and intersecting ranges only", () => {
  assert.ok(overlaps(lesson("a", MON, nine, 60), lesson("b", MON, nine + 45, 15)));
  assert.ok(!overlaps(lesson("a", MON, nine, 30), lesson("b", MON, nine + 30, 30)), "back-to-back is fine");
  assert.ok(!overlaps(lesson("a", MON, nine, 60), lesson("b", TUE, nine, 60)), "different date");
});

test("canPlace refuses overlaps, off-grid times and times outside the day", () => {
  const week = [lesson("math", MON, nine, 60)];
  assert.ok(canPlace({ date: MON, start: nine + 60, duration: 30 }, week));
  assert.ok(!canPlace({ date: MON, start: nine + 30, duration: 15 }, week));
  assert.ok(!canPlace({ date: MON, start: nine + 5, duration: 15 }, []), "not on a slot boundary");
  assert.ok(!canPlace({ date: MON, start: DAY_END - 30, duration: 60 }, []), "runs past the end of the day");
  assert.ok(canPlace({ date: MON, start: DAY_END - 60, duration: 60 }, []), "ends exactly at the end of the day");
  assert.ok(!canPlace({ date: SAT, start: nine, duration: 15 }, []), "weekends are not school days");
  assert.ok(!canPlace({ date: "2026-02-30", start: nine, duration: 15 }, []), "not a real date");
});

test("canPlace ignores the lesson being moved", () => {
  const week = [lesson("math", MON, nine, 60)];
  assert.ok(canPlace({ date: MON, start: nine + 15, duration: 60 }, week, "math"));
});

test("time and duration labels", () => {
  assert.equal(formatTime(7 * 60), "7:00");
  assert.equal(formatTime(12 * 60 + 45), "12:45");
  assert.equal(formatTime(13 * 60 + 5), "1:05");
  assert.equal(formatTimeWithPeriod(11 * 60 + 45), "11:45 AM");
  assert.equal(formatTimeWithPeriod(12 * 60), "12:00 PM");
  assert.equal(timeRange(nine + 30, 60), "9:30 – 10:30");
  assert.deepEqual([15, 30, 60].map(durationLabel), ["15 min", "30 min", "1 hr"]);
});
