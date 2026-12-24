# JojosPlanner — Handoff

**Purpose:** Single source of truth for decisions and status, tracked here.

## Stack
Plain HTML + CSS, TypeScript compiled by `tsc` (`src/` → `js/`), no bundler, no backend. Data in IndexedDB via Dexie (`vendor/dexie.mjs`, import map), same as Wishlist. Tests with `node:test`.

## Current Status
- **JojosPlanner v1** (`features/jojosplanner-v1-plan.md`, incl. the calendar/IndexedDB addendum) — built and browser-tested: real dated lessons, Week/Month/Year views with ‹ › / Today and hash routes, 15/30/60-min cards with pointer drag + snapping + overlap refusal, create/edit dialog with date picker (school days only), keyboard moves, delete/clear-week with undo, Dexie storage with one-time migration from the first build's `localStorage`. 25 tests pass. Not yet committed (no git repo). Next: Josie's feedback; deferred items in the plan.

## Locked-in Decisions
(populate as ADRs land in adr/)

## Key Learnings
- `serve` 14 on Windows showed a directory listing at `/` instead of `index.html`; `serve.json` now rewrites `/` to `/index.html`. Restart the dev server after changing `serve.json`.
- `npm install <pkg>` does not run `postinstall`; run plain `npm install` to refresh `vendor/`.
- The browser can hold on to an old `styles.css`; hard-reload when a CSS change doesn't show.

## Workflow
- Feature plans live in `features/` — one file per unit of work (see `feature-plan` skill)
- Completed features become numbered ADRs in `adr/` (see `close-feature` skill)
- This doc stays current via the `handoff-sync` skill
