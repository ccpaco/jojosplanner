# JojosPlanner — Handoff

**Purpose:** Single source of truth for decisions and status, tracked here.

## Stack
Plain HTML + CSS, TypeScript compiled by `tsc` (`src/` → `js/`), no bundler, no backend. Data in IndexedDB via Dexie (`vendor/dexie.mjs`, import map), same as Wishlist. Tests with `node:test`.

## Current Status
- **JojosPlanner v1** (`features/jojosplanner-v1-plan.md`, incl. the calendar/IndexedDB addendum) — built and browser-tested: real dated lessons, Week/Month/Year views with ‹ › / Today and hash routes, 15/30/60-min cards with pointer drag + snapping + overlap refusal, create/edit dialog, custom pastel calendar picker (lesson date with weekends greyed out; header label jumps to any date; dots on lesson days), phone layout (one-day week view with day strip, press-and-hold touch drag, bottom-sheet dialog), backup & restore (validated JSON file, preview + safety copy, all-or-nothing restore, 30-day reminder) and a strict CSP, keyboard moves, delete/clear-week with undo, Dexie storage with one-time migration from the first build's `localStorage`. 42 tests pass. Commits on `main`: `22e290f` initial, `1ff5162` date picker (no remote). Phone layout and backup/restore are uncommitted. Touch drag was verified with simulated touch events, not yet on a real phone. Next: Josie's feedback; deferred items in the plan.

## Locked-in Decisions
(populate as ADRs land in adr/)

## Key Learnings
- `serve` 14 on Windows showed a directory listing at `/` instead of `index.html`; `serve.json` now rewrites `/` to `/index.html`. Restart the dev server after changing `serve.json`.
- `npm install <pkg>` does not run `postinstall`; run plain `npm install` to refresh `vendor/`.
- Escape inside a popover that sits in a modal `<dialog>` can close both; the picker cancels Escape in its own keydown handler.
- Synthetic touch `PointerEvent`s can't take pointer capture; stub `setPointerCapture` in the page to test the long-press drag from DevTools.
- The CSP pins the import map by SHA-256; editing the import map needs a new hash (`npm test` fails until it matches).
- On phones the header is a grid; it needs `justify-content: normal` or the desktop `space-between` shrinks its rows to content width.
- The browser can hold on to an old `styles.css`; hard-reload when a CSS change doesn't show.

## Workflow
- Feature plans live in `features/` — one file per unit of work (see `feature-plan` skill)
- Completed features become numbered ADRs in `adr/` (see `close-feature` skill)
- This doc stays current via the `handoff-sync` skill
