# JojosPlanner 🌸

A lesson planner for Josie that follows the real calendar. Block out any school week (Monday–Friday, 7:00 AM–5:00 PM) in **15-minute, 30-minute and 1-hour** lessons, drag the cards around to rearrange them, and zoom out to a month or a whole year. Plain HTML, TypeScript compiled with `tsc`, CSS, and Dexie.js over IndexedDB. No bundler, no backend. All data stays in the browser on the device.

## Using it

- **Week / Month / Year**: switch views at the top. ‹ › step back and forward by a week, month or year; **Today** jumps back. The address bar remembers where you are (`#/week/2026-12-21`, `#/month/2026-12`, `#/year/2026`), so reload and Back work. On a weekend the planner opens on the coming week.
- **Jump to any date**: click the date range in the header (e.g. "Dec 21 – 25, 2026 ▾") to open a calendar. Days with lessons have a dot.
- **Month** shows each day's lessons; **Year** tints the days that have lessons. Click any day to open its week, or a month name in Year view to open that month.

- **Add a lesson**: drag a **15 min / 30 min / 1 hr** chip from the toolbar onto the grid, click a chip (it picks the first free spot), or click any empty slot.
- **Move a lesson**: drag its card. The drop spot turns green when it fits and red when it would overlap another lesson or run past 5:00 PM. A red drop puts the card back where it was.
- **Edit**: click a card to change its title, date, time, length, colour or notes. The date opens the same pastel calendar, with weekends greyed out. Picking a date in another week saves it there and jumps to that week. Lessons go on school days only.
- **Calendar keyboard**: arrows move a day or week, Home/End the start/end of the week, PageUp/PageDown a month (Shift for a year), Enter picks, Escape closes.
- **Keyboard**: Tab to a card, then use the arrow keys (↑↓ moves 15 minutes, ←→ moves a day), Enter to edit, Delete to remove.
- **Delete / Clear this week** can be undone from the message that pops up at the bottom.

Works with mouse, pen and touch (iPad), because dragging uses Pointer Events. Browsers can clear site data, so treat the device as the only copy until export/backup lands.

## Run it locally

```
npm install        # also copies dexie.mjs into vendor/
npm run dev        # tsc --watch + static server on http://localhost:3000
npm test           # builds, then runs the node:test suites
```

## Layout

| Path | Purpose |
| --- | --- |
| `index.html` | The page: calendar nav, toolbar, Week/Month/Year containers, lesson dialog, undo toast. Its import map points `dexie` at `vendor/dexie.mjs`. |
| `src/planner.ts` | Routing, the week grid, pointer dragging, dialog, keyboard moves, undo. |
| `src/calendar.ts` | Month and Year views. |
| `src/datepicker.ts` | Shared calendar popover (Popover API, roving-tabindex grid) used by the header and the lesson dialog. |
| `src/db.ts` | Dexie schema (`lessons: id, date`) and range queries; one-time move of old `localStorage` data. |
| `src/dates.ts`, `src/route.ts`, `src/schedule.ts`, `src/legacy.ts` | Pure logic (calendar maths, URL routes, overlap checks, old-data conversion). No DOM, unit-tested. |
| `styles.css` | Pink & white theme with six pastel lesson colours. |
| `tests/` | `node:test` suites run against the compiled `js/`. |
| `features/`, `adr/`, `docs/` | Feature plans, architecture decisions, and the handoff doc. |
