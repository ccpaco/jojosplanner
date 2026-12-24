// Catches easy-to-forget wiring between the page, the compiled scripts and the stylesheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), "utf8");
const html = read("index.html");
const css = read("styles.css");

test("index.html loads files that exist", () => {
  for (const [, ref] of html.matchAll(/(?:src|href)="((?:js\/|styles)[^"]+)"/g)) {
    assert.ok(fs.existsSync(new URL(ref, root)), `${ref} not found`);
  }
});

test("every id the planner looks up exists in index.html", () => {
  const ids = [...read("src/planner.ts").matchAll(/\$<[^>]+>\("#([\w-]+)"\)/g)].map((m) => m[1]);
  assert.ok(ids.length > 5);
  for (const id of ids) assert.match(html, new RegExp(`id="${id}"`), `#${id} missing from index.html`);
});

test("every lesson colour has a CSS class", async () => {
  const { COLORS } = await import("../js/schedule.js");
  for (const color of COLORS) assert.match(css, new RegExp(`\\.color-${color}\\s*\\{`), `.color-${color} missing`);
});

test("page has the viewport meta and a title", () => {
  assert.match(html, /<meta name="viewport"[^>]*viewport-fit=cover/);
  assert.match(html, /<title>JojosPlanner<\/title>/);
});

test("the import map points dexie at the vendored copy", () => {
  const map = JSON.parse(/<script type="importmap">(.*?)<\/script>/s.exec(html)[1]);
  assert.equal(map.imports.dexie, "./vendor/dexie.mjs");
  assert.ok(fs.existsSync(new URL("vendor/dexie.mjs", root)), "run npm install to copy dexie.mjs into vendor/");
  assert.ok(html.indexOf("importmap") < html.indexOf('src="js/planner.js"'), "the import map must come before the module script");
});
