import { test } from "node:test";
import assert from "node:assert/strict";
import { convertLegacy } from "../js/legacy.js";

const old = { id: "1", title: "Math", notes: "p. 12", day: 2, start: 540, duration: 30, color: "mint" };

test("convertLegacy puts each old lesson on its weekday of the given week", () => {
  assert.deepEqual(convertLegacy([old], "2026-12-21"), [
    { id: "1", title: "Math", notes: "p. 12", date: "2026-12-23", start: 540, duration: 30, color: "mint" },
  ]);
});

test("convertLegacy drops malformed entries and non-arrays", () => {
  assert.deepEqual(convertLegacy({ lessons: [old] }, "2026-12-21"), []);
  assert.deepEqual(convertLegacy(null, "2026-12-21"), []);
  const bad = [{ ...old, day: 5 }, { ...old, duration: 45 }, { ...old, color: "neon" }, { ...old, title: 3 }, null, "x"];
  assert.equal(convertLegacy([old, ...bad], "2026-12-21").length, 1);
});
