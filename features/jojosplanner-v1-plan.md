# JojosPlanner v1 — Feature Plan

## Context
JojosPlanner is a lesson planner for Josie, a teacher. She needs to block out her school week in 15-minute, 30-minute and 1-hour chunks, and move those blocks around by dragging them between time slots. It should look soft and friendly: pink and white with pastel accents.

## High-Level Architecture Decisions
- **Same stack as Wishlist / BudgetBrothaPWA**: plain HTML page, TypeScript compiled by `tsc` (`src/` → `js/`), one CSS file, no bundler, no backend, `node:test` for the pure logic. `npm run dev` runs `tsc --watch` and a static server on port 3000.
- **Weekly grid, Monday–Friday, 7:00 AM–5:00 PM, 15-minute rows.** Every block starts on a 15-minute boundary, so a 15-min block fills one row, 30 min two rows, 1 hour four rows.
- **Data model**: one `Lesson` record — `id`, `title`, `notes`, `day` (0–4), `start` (minutes after midnight), `duration` (15 | 30 | 60), `color` (one of six pastel names). Stored as JSON in `localStorage` under a versioned key.
- **Drag with Pointer Events, not the HTML5 drag-and-drop API.** HTML5 DnD doesn't fire on touch screens, and a teacher is likely to use an iPad. Pointer Events cover mouse, pen and touch with one code path, and let the card follow the finger and snap to the grid.
- **No overlaps.** A drop that would overlap another lesson, or run past the end of the day, is refused and the card returns to where it was. The target slot is tinted green/red while dragging so the result is clear before letting go.
- **Palette of three "chips"** (15 min, 30 min, 1 hr) that are dragged onto the grid to create a lesson in that slot, then a dialog asks for the title. Clicking an empty slot also opens the dialog.
- **Keyboard access**: lesson cards are focusable buttons; arrow keys move them by 15 minutes or by a day, Enter opens the edit dialog, Delete removes it.
- **Pure logic in `src/schedule.ts`** (overlap check, snapping, slot ↔ time conversion, time labels) with no DOM, so it's unit-tested.
- **Palette colours**: blush pink as the brand colour on white, plus pastel lavender, mint, peach, sky and butter for lesson cards. Text on cards is a dark plum so it stays readable (WCAG AA).

## Alternatives Considered
- **HTML5 drag-and-drop** — rejected; it doesn't work on touch devices without a polyfill.
- **A library (SortableJS, interact.js, FullCalendar)** — rejected; the grid math is small, and the other projects avoid dependencies where they can.
- **IndexedDB / Dexie** — rejected for v1; one small array of lessons fits easily in `localStorage`. Revisit if multiple weeks or attachments are added.
- **Letting lessons overlap side by side (calendar-style)** — rejected; a teacher teaches one thing at a time, so an overlap is almost always a mistake.

## Implementation Steps

### High Impact
- `src/schedule.ts` + tests: constants (day start/end, slot size), `snapToSlot`, `overlaps`, `canPlace`, `formatTime`, `timeLabel`.
- `src/planner.ts`: render the grid, render lessons positioned by CSS grid rows, pointer-based drag with snapping and valid/invalid preview.

### Medium Impact
- Create/edit `<dialog>` (title, notes, duration, colour), delete, palette chips.
- `src/store.ts`: load/save lessons in `localStorage`, tolerant of missing/corrupt data.
- Keyboard moves and focus handling.

### Low Impact
- Pastel styles, `package.json`, `tsconfig.json`, `scripts/dev.mjs`, `.claude/launch.json`, `.gitignore`, README.

## Addendum — real calendar dates + IndexedDB
Josie needs the planner to follow the real calendar, not one reusable week.

- **Lessons carry a real `date` ("YYYY-MM-DD")** instead of a 0–4 weekday. Overlaps are checked per date. Lessons go on school days only (Mon–Fri).
- **Three views**: Week (the editable Mon–Fri grid with dated headers), Month (calendar with lesson pills per day), Year (12 mini months; days with lessons are tinted). Clicking a day in Month/Year opens that week; ‹ › step by the current view's unit; Today jumps back.
- **The view lives in the URL hash** (`#/week/2026-12-21`, `#/month/2026-12`, `#/year/2026`) so reload and the browser Back button keep her place. On a weekend the default week is the coming one.
- **Dexie over IndexedDB, same as Wishlist**: `vendor/dexie.mjs` copied on `postinstall`, loaded through an import map; table `lessons: id, date` so a week/month/year is one indexed range query.
- **Date maths in `src/dates.ts`** uses UTC arithmetic on date strings so daylight-saving changes never shift a day; unit-tested, including weeks that cross months and years.
- **One-time migration**: lessons saved by the first build in `localStorage` are moved into IndexedDB on the current week, then the old key is removed.
- **Custom date picker** (`src/datepicker.ts`) instead of the native `<input type="date">`, which looks different on every browser and can't grey out weekends or mark lesson days. One shared popover using the Popover API; it is moved inside the open `<dialog>` because a modal dialog makes everything outside it inert, and it cancels Escape itself so Escape never closes the lesson dialog too. Used for the lesson date and for jumping to any date from the header label.
- **Alternative rejected**: a Sun–Sat week. Schools run Mon–Fri, and ISO weeks start on Monday.

## Addendum — phone layout
- **Up to 640px wide, Week view shows one day** with a five-day strip above the grid (dots per lesson). The strip is also a drop target: dropping a lesson on a day moves it there at the same time. Wider screens keep the five-column grid.
- **The selected day lives in the week hash** (`#/week/2026-12-24`), so reload and ‹ › (which keep the weekday) don't jump back to Monday.
- **Touch dragging needs a 350 ms press-and-hold** on lesson cards (`touch-action: manipulation`), so swiping still scrolls the page; while dragging, a non-passive `touchmove` handler stops the page scrolling. Toolbar chips drag straight away because they're dedicated handles. Mouse and pen are unchanged.
- **Alternative rejected**: keep the 5-column grid and scroll sideways — on a 375px phone that showed under two days at once and fought with vertical scrolling.
- Month cells swap pills for coloured dots; the lesson dialog becomes a bottom sheet; hover effects only apply on devices that can hover; navigating (including Android's Back gesture) closes an open lesson form.

## Addendum — backup & restore (same design as BudgetBrotha)
- **JSON file `{ app: "JojosPlanner", format: 1, exportedAt, data: { lessons } }`**, downloaded through a blob link. `format` lets later versions upgrade old files.
- **Restore replaces everything** in one Dexie read-write transaction (clear + bulkAdd), so a failure leaves the current lessons untouched. No merging.
- **The file is untrusted input** (`src/backup.ts`, pure and unit-tested with hostile files): size checked before reading (16 MB) and at most 50,000 lessons; `JSON.parse` with a reviver that rejects `__proto__`/`constructor`/`prototype`; lessons rebuilt field by field from own properties, unknown fields dropped; ids, titles (1–80), notes (≤500, no control/bidi characters), real school-day dates, 15-minute starts inside school hours, durations, colours and no overlaps all checked; error messages name a location and a fixed reason, never file contents.
- **Flow**: Download, or Restore → pick file → preview (count, date range, export date) → optional safety download of current lessons → confirm → reload with a "Restored …" message. Each export is run back through the validator. The lesson form's `maxlength` matches the validator, enforced by a test.
- **Reminder**: dot on the Backup button and a banner when there are lessons and no backup in 30 days (last-backup time in `localStorage`).
- **Content Security Policy** meta tag (script-src self + import-map hash, no unsafe-inline/eval, object-src/base-uri/form-action none, Trusted Types required) with tests that ban HTML-string sinks, inline handlers/styles and invisible bidi characters.
- **Alternatives rejected**: cloud sync (breaks local-only), File System Access API autosave (not on Android/iOS), encrypted backups (deferred: a lost password loses the data).

## Open Questions / Deferred
- Weekend lessons (Saturday school, tutoring) — currently refused.
- Repeating lessons (e.g. "Math every weekday at 9:00").
- Copy a week to another week.
- Printing the week.
- PWA install + offline service worker, like the sibling projects.
- Resizing a card by dragging its bottom edge (v1 changes duration in the dialog).
