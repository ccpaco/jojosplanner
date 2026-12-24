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

### Backup & restore

Lessons are stored only in this browser on this device, so back them up now and then:

- **Backup** (top of the page) → **Download backup** saves `jojosplanner-backup-YYYY-MM-DD.json`. Keep it somewhere safe (email it to yourself, Drive, iCloud). It isn't encrypted.
- **Restore from backup** checks the file, shows what's in it (number of lessons and date range), offers to download your current lessons first, and only then replaces everything in one step. If anything goes wrong, nothing changes.
- A banner and a dot on the Backup button appear when there are lessons and no backup in the last 30 days.
- The same file works on another device: back up on the laptop, restore on the phone.

### On a phone

- Week view shows **one day at a time**. Tap a day in the strip above the grid (each day shows a dot per lesson) or use ‹ › to change week; it stays on the same weekday.
- **Press and hold** a lesson to pick it up, then drag it to a new time — or onto a day in the strip to move it to that day at the same time. A normal swipe scrolls the page.
- Month view shows coloured dots instead of lesson names; Year view shows one month per row. The lesson form opens as a bottom sheet.

Works with mouse, pen and touch (phone, iPad), because dragging uses Pointer Events. Browsers can clear site data, so download backups regularly.

The page carries a strict Content Security Policy (scripts only from the app itself plus the hashed import map, Trusted Types enforced). If you edit the import map in `index.html`, recompute its hash; `npm test` tells you when it no longer matches.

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
| `src/backup.ts`, `src/backupPanel.ts` | Backup file format and validator (untrusted input: allowlisted fields, fixed error messages, size and count limits), and the Backup & restore dialog with the 30-day reminder. |
| `src/datepicker.ts` | Shared calendar popover (Popover API, roving-tabindex grid) used by the header and the lesson dialog. |
| `src/db.ts` | Dexie schema (`lessons: id, date`) and range queries; one-time move of old `localStorage` data. |
| `src/dates.ts`, `src/route.ts`, `src/schedule.ts`, `src/legacy.ts` | Pure logic (calendar maths, URL routes, overlap checks, old-data conversion). No DOM, unit-tested. |
| `styles.css` | Pink & white theme with six pastel lesson colours. |
| `tests/` | `node:test` suites run against the compiled `js/`. |
| `features/`, `adr/`, `docs/` | Feature plans, architecture decisions, and the handoff doc. |

## Deploying to GitHub Pages

The browser needs the compiled `js/` and `vendor/dexie.mjs`, which are build output and not committed, so Pages can't serve the repo as-is. `.github/workflows/pages.yml` runs `npm ci` and `npm test` on every push to `main`, then publishes `index.html`, `styles.css`, `js/` and `vendor/`. One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**. A failing test stops the deploy.

## License

[MIT](LICENSE) © 2026 JojosPlanner contributors
