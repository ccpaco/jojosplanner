import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRoute, periodLabel, routeHash, step, switchTo } from "../js/route.js";

const TODAY = "2026-12-24"; // a Thursday

test("parseRoute reads each view and normalises a week to its Monday", () => {
  assert.deepEqual(parseRoute("#/week/2026-12-24", TODAY), { kind: "week", monday: "2026-12-21" });
  assert.deepEqual(parseRoute("#/month/2027-02", TODAY), { kind: "month", year: 2027, month: 2 });
  assert.deepEqual(parseRoute("#/year/2030", TODAY), { kind: "year", year: 2030 });
});

test("parseRoute falls back to today's period for missing or bad values", () => {
  assert.deepEqual(parseRoute("", TODAY), { kind: "week", monday: "2026-12-21" });
  assert.deepEqual(parseRoute("#/week/2026-02-30", TODAY), { kind: "week", monday: "2026-12-21" });
  assert.deepEqual(parseRoute("#/month/2026-13", TODAY), { kind: "month", year: 2026, month: 12 });
  assert.deepEqual(parseRoute("#/year/abc", TODAY), { kind: "year", year: 2026 });
  assert.deepEqual(parseRoute("#/nonsense", "2026-12-26"), { kind: "week", monday: "2026-12-28" });
});

test("routeHash round-trips through parseRoute", () => {
  for (const view of [{ kind: "week", monday: "2027-01-04" }, { kind: "month", year: 2027, month: 3 }, { kind: "year", year: 2027 }]) {
    assert.deepEqual(parseRoute(routeHash(view), TODAY), view);
  }
  assert.equal(routeHash({ kind: "month", year: 2027, month: 3 }), "#/month/2027-03");
});

test("step moves by a week, a month or a year across boundaries", () => {
  assert.deepEqual(step({ kind: "week", monday: "2026-12-28" }, 1), { kind: "week", monday: "2027-01-04" });
  assert.deepEqual(step({ kind: "week", monday: "2026-12-28" }, -1), { kind: "week", monday: "2026-12-21" });
  assert.deepEqual(step({ kind: "month", year: 2026, month: 12 }, 1), { kind: "month", year: 2027, month: 1 });
  assert.deepEqual(step({ kind: "year", year: 2026 }, -1), { kind: "year", year: 2025 });
});

test("periodLabel", () => {
  assert.equal(periodLabel({ kind: "week", monday: "2026-12-21" }), "Dec 21 – 25, 2026");
  assert.equal(periodLabel({ kind: "month", year: 2026, month: 12 }), "December 2026");
  assert.equal(periodLabel({ kind: "year", year: 2026 }), "2026");
});

test("switchTo keeps the same stretch of time when changing views", () => {
  const week = { kind: "week", monday: "2027-03-08" };
  assert.deepEqual(switchTo("month", week, TODAY), { kind: "month", year: 2027, month: 3 });
  assert.deepEqual(switchTo("year", week, TODAY), { kind: "year", year: 2027 });
  assert.deepEqual(switchTo("week", { kind: "month", year: 2026, month: 12 }, TODAY), { kind: "week", monday: "2026-12-21" }, "today's week");
  assert.deepEqual(switchTo("week", { kind: "month", year: 2027, month: 8 }, TODAY), { kind: "week", monday: "2027-08-02" }, "first school week of Aug 2027");
  assert.deepEqual(switchTo("month", { kind: "year", year: 2026 }, TODAY), { kind: "month", year: 2026, month: 12 });
  assert.deepEqual(switchTo("month", { kind: "year", year: 2028 }, TODAY), { kind: "month", year: 2028, month: 1 });
});

test("viewContaining and anchorDate", async () => {
  const { viewContaining, anchorDate } = await import("../js/route.js");
  assert.deepEqual(viewContaining("week", "2027-03-10"), { kind: "week", monday: "2027-03-08" });
  assert.deepEqual(viewContaining("week", "2027-03-13"), { kind: "week", monday: "2027-03-15" }, "Saturday opens the coming week");
  assert.deepEqual(viewContaining("month", "2027-03-10"), { kind: "month", year: 2027, month: 3 });
  assert.deepEqual(viewContaining("year", "2027-03-10"), { kind: "year", year: 2027 });
  assert.equal(anchorDate({ kind: "week", monday: "2026-12-21" }, TODAY), TODAY);
  assert.equal(anchorDate({ kind: "week", monday: "2027-03-08" }, TODAY), "2027-03-08");
  assert.equal(anchorDate({ kind: "month", year: 2027, month: 5 }, TODAY), "2027-05-01");
  assert.equal(anchorDate({ kind: "year", year: 2026 }, TODAY), TODAY);
});
