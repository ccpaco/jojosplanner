import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, addMonths, daysInMonth, defaultWeek, isISODate, isSchoolDay, longDate, mediumDate, monthGrid, monthLabel, schoolWeek, startOfWeek, weekLabel, weekday,
} from "../js/dates.js";

test("isISODate accepts only real calendar dates", () => {
  assert.ok(isISODate("2026-12-24"));
  assert.ok(isISODate("2028-02-29"), "leap day");
  assert.ok(!isISODate("2026-02-29"));
  assert.ok(!isISODate("2026-13-01"));
  assert.ok(!isISODate("2026-1-5"));
  assert.ok(!isISODate(20261224));
});

test("addDays crosses months, years and daylight-saving changes", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-03-07", 1), "2026-03-08"); // US DST starts Mar 8 2026
  assert.equal(addDays("2026-11-01", 1), "2026-11-02"); // US DST ends Nov 1 2026
});

test("weekday, startOfWeek and schoolWeek use Monday-first weeks", () => {
  assert.equal(weekday("2026-12-21"), 0); // Monday
  assert.equal(weekday("2026-12-27"), 6); // Sunday
  assert.equal(startOfWeek("2026-12-27"), "2026-12-21");
  assert.equal(startOfWeek("2027-01-01"), "2026-12-28");
  assert.deepEqual(schoolWeek("2026-12-28"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.ok(isSchoolDay("2026-12-25") && !isSchoolDay("2026-12-26"));
});

test("defaultWeek opens the coming week on weekends", () => {
  assert.equal(defaultWeek("2026-12-24"), "2026-12-21");
  assert.equal(defaultWeek("2026-12-26"), "2026-12-28");
  assert.equal(defaultWeek("2026-12-27"), "2026-12-28");
});

test("months: lengths, stepping and calendar grids", () => {
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(daysInMonth(2026, 12), 31);
  assert.deepEqual(addMonths(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(addMonths(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(addMonths(2026, 5, -17), { year: 2024, month: 12 });

  const dec = monthGrid(2026, 12); // Dec 1 2026 is a Tuesday, Dec 31 a Thursday
  assert.equal(dec[0][0], "2026-11-30");
  assert.equal(dec.at(-1).at(-1), "2027-01-03");
  assert.ok(dec.every((week) => week.length === 7 && weekday(week[0]) === 0));
  assert.equal(monthGrid(2021, 2).length, 4, "Feb 2021 starts on a Monday and fills exactly four weeks");
});

test("labels", () => {
  assert.equal(weekLabel("2026-12-21"), "Dec 21 – 25, 2026");
  assert.equal(weekLabel("2026-03-30"), "Mar 30 – Apr 3, 2026");
  assert.equal(weekLabel("2025-12-29"), "Dec 29, 2025 – Jan 2, 2026");
  assert.equal(monthLabel(2026, 12), "December 2026");
  assert.equal(longDate("2026-12-24"), "Thursday, December 24, 2026");
  assert.equal(mediumDate("2026-12-24"), "Thu, Dec 24, 2026");
});

test("dateForKey moves a calendar focus by day, week, month and year", async () => {
  const { dateForKey } = await import("../js/dates.js");
  assert.equal(dateForKey("2026-12-31", "ArrowRight"), "2027-01-01");
  assert.equal(dateForKey("2026-12-01", "ArrowUp"), "2026-11-24");
  assert.equal(dateForKey("2026-12-24", "Home"), "2026-12-21");
  assert.equal(dateForKey("2026-12-24", "End"), "2026-12-27");
  assert.equal(dateForKey("2027-01-31", "PageDown"), "2027-02-28", "clamps to the shorter month");
  assert.equal(dateForKey("2028-02-29", "PageUp", true), "2027-02-28", "Shift+PageUp moves a year");
  assert.equal(dateForKey("2026-12-24", "Enter"), null);
});
