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

test("the page has a strict Content Security Policy whose hash matches the import map", async () => {
  const { createHash } = await import("node:crypto");
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
  assert.ok(csp, "missing CSP meta tag");
  for (const rule of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "require-trusted-types-for 'script'"]) assert.ok(csp.includes(rule), rule);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>(.*?)<\/script>/gs)];
  assert.equal(inline.length, 1, "only the import map may be an inline script");
  const hash = createHash("sha256").update(inline[0][1]).digest("base64");
  assert.ok(csp.includes(`'sha256-${hash}'`), "CSP hash doesn't match the import map (recompute it after editing the import map)");
});

test("no inline event handlers, inline styles or javascript: URLs", () => {
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /javascript:/i);
});

test("source never uses HTML-string or code-string sinks", () => {
  const banned = /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|\beval\s*\(|new Function\b|setTimeout\(\s*["'`]|setInterval\(\s*["'`]/;
  for (const name of fs.readdirSync(new URL("src/", root))) {
    const source = read(`src/${name}`).replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(source, banned, `src/${name} uses a banned sink`);
  }
});

test("source files contain no invisible bidi or zero-width characters (Trojan Source)", () => {
  const invisible = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/;
  const files = [...fs.readdirSync(new URL("src/", root)).map((n) => `src/${n}`), ...fs.readdirSync(new URL("tests/", root)).map((n) => `tests/${n}`), "index.html"];
  for (const file of files) assert.doesNotMatch(read(file), invisible, file);
});

test("the lesson form's maxlength matches what a restore accepts", async () => {
  const { TITLE_MAX, NOTES_MAX } = await import("../js/backup.js");
  assert.match(html, new RegExp(`<input name="title"[^>]*maxlength="${TITLE_MAX}"`));
  assert.match(html, new RegExp(`<textarea name="notes"[^>]*maxlength="${NOTES_MAX}"`));
});
