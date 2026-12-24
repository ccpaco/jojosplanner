// Page controller: routing between Week/Month/Year, the week grid with pointer dragging,
// the lesson dialog, keyboard moves, and undo. Lessons are stored in IndexedDB (see db.ts).
import { initBackupPanel, refreshBackupStatus } from "./backupPanel.js";
import { renderMonth, renderYear } from "./calendar.js";
import { closeDatePicker, openDatePicker } from "./datepicker.js";
import { deleteLessons, lessonsBetween, lessonsOn, migrateLegacyStorage, newId, restoreLessons, saveLesson } from "./db.js";
import { addDays, daysInMonth, isISODate, isSchoolDay, longDate, mediumDate, schoolWeek, shortDate, today, weekdayShort } from "./dates.js";
import { anchorDate, parseRoute, periodLabel, routeHash, step, switchTo, viewContaining, type View, type ViewKind } from "./route.js";
import {
  COLORS,
  DAY_START,
  SLOT,
  SLOT_COUNT,
  canPlace,
  durationLabel,
  formatTimeWithPeriod,
  isColor,
  isDuration,
  slotOf,
  snapToSlot,
  timeOfSlot,
  timeRange,
  type Color,
  type Duration,
  type Lesson,
  type Placement,
} from "./schedule.js";

const DRAG_THRESHOLD = 5; // px the pointer must travel before a press becomes a drag

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  return el;
};

const week = $<HTMLDivElement>("#week");
const dayStrip = $<HTMLDivElement>("#day-strip");
const weekView = $<HTMLElement>("#week-view");
const monthView = $<HTMLElement>("#month-view");
const yearView = $<HTMLElement>("#year-view");
const weekToolbar = $<HTMLDivElement>("#week-toolbar");
const dialog = $<HTMLDialogElement>("#lesson-dialog");
const form = $<HTMLFormElement>("#lesson-form");
const formError = $<HTMLParagraphElement>("#form-error");
const deleteButton = $<HTMLButtonElement>("#delete-lesson");
const toast = $<HTMLDivElement>("#toast");

let view: View = parseRoute(location.hash, today());
/** The Mon–Fri dates on screen in Week view. */
let weekDates: string[] = [];
/** Lessons in the visible week. */
let lessons: Lesson[] = [];
/** Slot cells by [visible column][slot], used to measure the grid while dragging. */
let slotCells: HTMLDivElement[][] = [];

/** On a phone the week grid shows one day at a time; the day strip above it picks which. */
const phone = matchMedia("(max-width: 640px)");
let selectedDay = 0; // index into weekDates
let shownMonday = ""; // the week last rendered, to tell a new week from a re-render
const HOLD_MS = 350; // touch press-and-hold before a lesson card starts dragging
const HOLD_SLOP = 8; // px a finger may wander during the hold

/** The dates shown as grid columns: the whole week, or just the selected day on a phone. */
const visibleDates = (): string[] => (phone.matches ? [weekDates[selectedDay]] : weekDates);

/** Shows another day of the visible week (phone layout). */
function showDay(index: number): void {
  if (index < 0 || index >= weekDates.length) return;
  selectedDay = index;
  history.replaceState(null, "", `#/week/${weekDates[index]}`);
  updateWeekLinks();
  buildWeekGrid(today());
  renderLessons();
}

/** ‹ › in Week view keep the same weekday, so a phone stays on e.g. Thursday from week to week. */
function updateWeekLinks(): void {
  const day = weekDates[selectedDay];
  $<HTMLAnchorElement>("#prev").href = `#/week/${addDays(day, -7)}`;
  $<HTMLAnchorElement>("#next").href = `#/week/${addDays(day, 7)}`;
}

phone.addEventListener("change", () => {
  if (view.kind === "week") showDay(selectedDay);
});

// ---------- Routing ----------

async function render(): Promise<void> {
  const now = today();
  // A week link may name a specific day (from Month/Year or Today); remember it before the hash is tidied.
  const linkedDay = /^#\/week\/(\d{4}-\d{2}-\d{2})/.exec(location.hash)?.[1];
  view = parseRoute(location.hash, now);
  const canonical = routeHash(view);
  // Week hashes are tidied below, once the selected day is known.
  if (view.kind !== "week" && location.hash !== canonical) history.replaceState(null, "", canonical);

  $<HTMLSpanElement>("#period-text").textContent = periodLabel(view);
  $<HTMLButtonElement>("#period-label").setAttribute("aria-label", `${periodLabel(view)}. Choose a date to jump to.`);
  $<HTMLAnchorElement>("#prev").href = routeHash(step(view, -1));
  $<HTMLAnchorElement>("#next").href = routeHash(step(view, 1));
  const unit = view.kind;
  $<HTMLAnchorElement>("#prev").setAttribute("aria-label", `Previous ${unit}`);
  $<HTMLAnchorElement>("#next").setAttribute("aria-label", `Next ${unit}`);
  $<HTMLAnchorElement>("#today").href =
    view.kind === "week" && isSchoolDay(now) ? `#/week/${now}` : routeHash(switchTo(view.kind, parseRoute(`#/${view.kind}`, now), now));
  document.querySelectorAll<HTMLAnchorElement>(".view-switch a").forEach((link) => {
    const kind = link.dataset.view as ViewKind;
    link.href = routeHash(switchTo(kind, view, now));
    if (kind === view.kind) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  weekView.hidden = view.kind !== "week";
  weekToolbar.hidden = view.kind !== "week";
  monthView.hidden = view.kind !== "month";
  yearView.hidden = view.kind !== "year";
  document.title = `${periodLabel(view)} · JojosPlanner`;

  if (view.kind === "week") {
    weekDates = schoolWeek(view.monday);
    if (linkedDay && weekDates.includes(linkedDay)) selectedDay = weekDates.indexOf(linkedDay);
    else if (view.monday !== shownMonday && weekDates.includes(now)) selectedDay = weekDates.indexOf(now);
    shownMonday = view.monday;
    // The week's hash names the selected day, so reload and ‹ › keep it.
    const dayHash = `#/week/${weekDates[selectedDay]}`;
    if (location.hash !== dayHash) history.replaceState(null, "", dayHash);
    updateWeekLinks();
    lessons = await lessonsBetween(weekDates[0], weekDates[4]);
    buildWeekGrid(now);
    renderLessons();
  } else if (view.kind === "month") {
    const from = `${view.year}-${String(view.month).padStart(2, "0")}-01`;
    // The grid shows the edges of neighbouring months too, so load a few days either side.
    const to = addDays(from, daysInMonth(view.year, view.month) + 6);
    renderMonth(monthView, view.year, view.month, await lessonsBetween(addDays(from, -6), to), now);
  } else {
    renderYear(yearView, view.year, await lessonsBetween(`${view.year}-01-01`, `${view.year}-12-31`), now);
  }
}

window.addEventListener("hashchange", () => {
  // Navigating away (e.g. Android's Back gesture) closes an open lesson form instead of leaving it over another view.
  if (dialog.open) dialog.close();
  void render();
});

/** Marks days that have lessons in the date pickers. */
async function lessonDates(from: string, to: string): Promise<Set<string>> {
  return new Set((await lessonsBetween(from, to)).map((l) => l.date));
}

// The period label opens a calendar to jump to any date, staying in the current view.
$<HTMLButtonElement>("#period-label").addEventListener("click", (event) => {
  openDatePicker({
    anchor: event.currentTarget as HTMLElement,
    value: anchorDate(view, today()),
    marks: lessonDates,
    onPick: (date) => {
      location.hash = routeHash(viewContaining(view.kind, date));
    },
  });
});

/** Shows the week containing `date` and adds it to the browser history. */
async function goToWeekOf(date: string): Promise<void> {
  const hash = routeHash(parseRoute(`#/week/${date}`, today()));
  if (location.hash !== hash) history.pushState(null, "", hash);
  await render();
}

// ---------- Week grid ----------

function buildWeekGrid(now: string): void {
  const columns = visibleDates();
  week.replaceChildren();
  week.style.setProperty("--slot-count", String(SLOT_COUNT));
  week.style.setProperty("--day-count", String(columns.length));
  week.setAttribute("aria-label", `Lessons for the week of ${longDate(weekDates[0])}`);

  week.append(Object.assign(document.createElement("div"), { className: "corner" }));
  columns.forEach((date, day) => {
    const header = document.createElement("div");
    header.className = "day-header";
    header.style.gridColumn = String(day + 2);
    const name = document.createElement("span");
    name.className = "day-name";
    name.textContent = weekdayShort(date);
    const num = document.createElement("span");
    num.className = "day-date";
    num.textContent = shortDate(date);
    header.append(name, num);
    header.title = longDate(date);
    if (date === now) {
      header.classList.add("today");
      header.setAttribute("aria-current", "date");
    }
    week.append(header);
  });

  for (let slot = 0; slot < SLOT_COUNT; slot += 4) {
    const label = document.createElement("div");
    label.className = slot === 0 ? "time-label first" : "time-label";
    label.style.gridRow = `${slot + 2} / span 4`;
    label.textContent = formatTimeWithPeriod(timeOfSlot(slot));
    week.append(label);
  }

  slotCells = columns.map((date, day) => {
    const column: HTMLDivElement[] = [];
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      const cell = document.createElement("div");
      cell.className = "slot";
      if (slot % 4 === 0) cell.classList.add("hour");
      if (date === now) cell.classList.add("today");
      cell.style.gridColumn = String(day + 2);
      cell.style.gridRow = String(slot + 2);
      cell.dataset.date = date;
      cell.dataset.start = String(timeOfSlot(slot));
      cell.title = `Add a lesson on ${longDate(date)} at ${formatTimeWithPeriod(timeOfSlot(slot))}`;
      column.push(cell);
      week.append(cell);
    }
    return column;
  });
  renderDayStrip(now);
}

/** Five day tabs (phone layout): name, date and a dot per lesson. Also a drop target while dragging. */
function renderDayStrip(now = today()): void {
  dayStrip.replaceChildren(
    ...weekDates.map((date, index) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "day-tab";
      tab.dataset.date = date;
      tab.dataset.index = String(index);
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(index === selectedDay));
      tab.setAttribute("aria-controls", "week");
      tab.tabIndex = index === selectedDay ? 0 : -1;
      if (date === now) tab.classList.add("today");
      const count = lessons.filter((l) => l.date === date).length;
      tab.setAttribute("aria-label", `${longDate(date)}, ${count === 1 ? "1 lesson" : `${count} lessons`}`);
      const name = Object.assign(document.createElement("span"), { className: "tab-name", textContent: weekdayShort(date) });
      const num = Object.assign(document.createElement("span"), { className: "tab-date", textContent: String(Number(date.slice(8))) });
      const dots = Object.assign(document.createElement("span"), { className: "tab-dots" });
      for (const lesson of lessons.filter((l) => l.date === date).slice(0, 4)) {
        dots.append(Object.assign(document.createElement("span"), { className: `dot color-${lesson.color}` }));
      }
      tab.append(name, num, dots);
      return tab;
    }),
  );
}

dayStrip.addEventListener("click", (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLButtonElement>(".day-tab");
  if (tab) showDay(Number(tab.dataset.index));
});

dayStrip.addEventListener("keydown", (event) => {
  const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
  if (!(event.key in moves)) return;
  event.preventDefault();
  showDay(Math.min(Math.max(selectedDay + moves[event.key], 0), weekDates.length - 1));
  dayStrip.querySelector<HTMLButtonElement>(`.day-tab[data-index="${selectedDay}"]`)?.focus();
});

week.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const card = target.closest<HTMLButtonElement>(".lesson");
  const lesson = card && lessons.find((l) => l.id === card.dataset.id);
  if (lesson) return openDialog({ mode: "edit", lesson });

  const cell = target.closest<HTMLDivElement>(".slot");
  if (cell) openDialog({ mode: "new", placement: { date: cell.dataset.date!, start: Number(cell.dataset.start), duration: 30 } });
});

function placeInGrid(el: HTMLElement, { date, start, duration }: Placement): void {
  el.style.gridColumn = String(visibleDates().indexOf(date) + 2);
  el.style.gridRow = `${slotOf(start) + 2} / span ${duration / SLOT}`;
}

function renderLessons(focusId?: string): void {
  week.querySelectorAll(".lesson").forEach((el) => el.remove());
  renderDayStrip();
  const columns = visibleDates();
  for (const lesson of lessons) {
    if (!columns.includes(lesson.date)) continue;
    const card = document.createElement("button");
    card.type = "button";
    card.className = `lesson color-${lesson.color} len-${lesson.duration}`;
    card.dataset.id = lesson.id;
    placeInGrid(card, lesson);

    const title = document.createElement("span");
    title.className = "lesson-title";
    title.textContent = lesson.title;
    const time = document.createElement("span");
    time.className = "lesson-time";
    time.textContent = timeRange(lesson.start, lesson.duration);
    card.append(title, time);

    if (lesson.notes) {
      const notes = document.createElement("span");
      notes.className = "lesson-notes";
      notes.textContent = lesson.notes;
      card.append(notes);
    }

    card.title = lesson.notes ? `${lesson.title}\n${lesson.notes}` : lesson.title;
    card.setAttribute(
      "aria-label",
      `${lesson.title}, ${longDate(lesson.date)}, ${timeRange(lesson.start, lesson.duration)}, ${durationLabel(lesson.duration)}. ` +
        "Arrow keys move it, Enter edits, Delete removes.",
    );
    week.append(card);
  }
  if (focusId) week.querySelector<HTMLButtonElement>(`.lesson[data-id="${CSS.escape(focusId)}"]`)?.focus();
}

/** Saves one lesson: updates the screen at once, then writes to IndexedDB. */
async function storeLesson(lesson: Lesson, focus = true): Promise<void> {
  lessons = [...lessons.filter((l) => l.id !== lesson.id), lesson];
  // On a phone, follow the lesson to its day so it doesn't vanish from view.
  if (!visibleDates().includes(lesson.date) && weekDates.includes(lesson.date)) showDay(weekDates.indexOf(lesson.date));
  renderLessons(focus ? lesson.id : undefined);
  await saveLesson(lesson);
  void refreshBackupStatus();
}

// ---------- Dragging ----------

interface DragSource {
  duration: Duration;
  /** The lesson being moved, or undefined when dragging a new block from the toolbar. */
  lesson?: Lesson;
  origin: HTMLElement;
  /** Distance from the pointer to the block's top-left corner. */
  grabX: number;
  grabY: number;
}

/** Converts a block's top-left screen position into a placement on the grid, or null if outside it. */
function placementAt(x: number, top: number, duration: Duration): Placement | null {
  const first = slotCells[0][0].getBoundingClientRect();
  const slotHeight = first.height;
  const day = slotCells.findIndex((column) => {
    const rect = column[0].getBoundingClientRect();
    return x >= rect.left && x < rect.right;
  });
  if (day === -1) return null;
  const gridBottom = slotCells[0][SLOT_COUNT - 1].getBoundingClientRect().bottom;
  if (top < first.top - slotHeight || top > gridBottom) return null;
  const start = snapToSlot(DAY_START + ((top - first.top) / slotHeight) * SLOT);
  return { date: visibleDates()[day], start, duration };
}

/** The day tab under the finger/pointer while dragging (phone layout), if any. */
function dayTabAt(x: number, y: number): HTMLButtonElement | null {
  return document.elementFromPoint(x, y)?.closest<HTMLButtonElement>(".day-tab") ?? null;
}

/** Earliest free start on `date` for a block of `duration`. */
function firstFreeOn(date: string, duration: Duration, ignoreId?: string): number | null {
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    if (canPlace({ date, start: timeOfSlot(slot), duration }, lessons, ignoreId)) return timeOfSlot(slot);
  }
  return null;
}

function startDragWatch(event: PointerEvent, source: DragSource): void {
  const startX = event.clientX;
  const startY = event.clientY;
  const pointerId = event.pointerId;
  // On touch, a lesson card needs a press-and-hold so an ordinary swipe still scrolls the page.
  const holdToStart = event.pointerType === "touch" && source.lesson !== undefined;
  let lastX = startX;
  let lastY = startY;
  let holdTimer: number | undefined;
  if (!holdToStart) source.origin.setPointerCapture(pointerId);

  let ghost: HTMLElement | null = null;
  let preview: HTMLDivElement | null = null;
  let target: Placement | null = null;
  let valid = false;
  let overTab: HTMLButtonElement | null = null;

  const markTab = (tab: HTMLButtonElement | null, ok: boolean): void => {
    if (overTab && overTab !== tab) overTab.classList.remove("drop-ok", "drop-bad");
    overTab = tab;
    tab?.classList.toggle("drop-ok", ok);
    tab?.classList.toggle("drop-bad", !ok);
  };

  const begin = (): void => {
    const cellRect = slotCells[0][0].getBoundingClientRect();
    ghost = document.createElement("div");
    ghost.className = `lesson ghost color-${source.lesson?.color ?? "pink"} len-${source.duration}`;
    ghost.style.width = `${cellRect.width - 6}px`;
    ghost.style.height = `${cellRect.height * (source.duration / SLOT) - 2}px`;
    ghost.textContent = source.lesson?.title ?? `New ${durationLabel(source.duration)} block`;
    document.body.append(ghost);

    if (!source.lesson) {
      // A toolbar chip is small; grab the new block near its top-left so it lines up with the pointer.
      source.grabX = 16;
      source.grabY = 10;
    }

    preview = document.createElement("div");
    preview.className = "drop-preview";
    preview.setAttribute("aria-hidden", "true");
    week.append(preview);

    source.origin.classList.add("dragging");
    document.body.classList.add("is-dragging");
  };

  const update = (x: number, y: number): void => {
    const top = y - source.grabY;
    ghost!.style.transform = `translate(${x - source.grabX}px, ${top}px)`;

    // Dropping on a day tab moves the lesson to that day at the same time (or the first free time for a new block).
    const tab = dayTabAt(x, y);
    if (tab) {
      const date = tab.dataset.date!;
      const start = source.lesson ? source.lesson.start : firstFreeOn(date, source.duration);
      target = start === null ? null : { date, start, duration: source.duration };
      valid = target !== null && canPlace(target, lessons, source.lesson?.id);
      markTab(tab, valid);
      preview!.hidden = true;
      return;
    }
    markTab(null, false);

    target = placementAt(x, top, source.duration);
    if (target) {
      valid = canPlace(target, lessons, source.lesson?.id);
      placeInGrid(preview!, target);
      preview!.hidden = false;
      preview!.classList.toggle("invalid", !valid);
      preview!.textContent = valid ? timeRange(target.start, target.duration) : "Doesn't fit here";
    } else {
      valid = false;
      preview!.hidden = true;
    }
    autoScroll(y);
  };

  const move = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return;
    lastX = e.clientX;
    lastY = e.clientY;
    if (!ghost) {
      const distance = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (holdToStart) {
        if (distance > HOLD_SLOP) finish(true); // a swipe: let the page scroll
        return;
      }
      if (distance < DRAG_THRESHOLD) return;
      begin();
    }
    update(e.clientX, e.clientY);
  };

  if (holdToStart) {
    holdTimer = window.setTimeout(() => {
      source.origin.setPointerCapture(pointerId);
      begin();
      navigator.vibrate?.(12);
      update(lastX, lastY);
    }, HOLD_MS);
  }

  const finish = (cancelled: boolean): void => {
    window.clearTimeout(holdTimer);
    source.origin.removeEventListener("pointermove", move);
    source.origin.removeEventListener("pointerup", up);
    source.origin.removeEventListener("pointercancel", cancel);
    source.origin.removeEventListener("keydown", escape);
    if (source.origin.hasPointerCapture(pointerId)) source.origin.releasePointerCapture(pointerId);
    if (!ghost) return; // a plain click: the click handler takes it from here

    ghost.remove();
    preview?.remove();
    markTab(null, false);
    source.origin.classList.remove("dragging");
    document.body.classList.remove("is-dragging");
    // The pointerup is followed by a click on the origin; swallow it so a drag doesn't also open the dialog.
    const swallow = (c: Event): void => c.stopImmediatePropagation();
    source.origin.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => source.origin.removeEventListener("click", swallow, { capture: true }), 0);

    if (cancelled || !target || !valid) return;
    if (source.lesson) void storeLesson({ ...source.lesson, date: target.date, start: target.start });
    else if (!visibleDates().includes(target.date)) {
      showDay(weekDates.indexOf(target.date));
      openDialog({ mode: "new", placement: target });
    }
    else openDialog({ mode: "new", placement: target });
  };

  const up = (e: PointerEvent): void => {
    if (e.pointerId === pointerId) finish(false);
  };
  const cancel = (e: PointerEvent): void => {
    if (e.pointerId === pointerId) finish(true);
  };
  const escape = (e: KeyboardEvent): void => {
    if (e.key === "Escape") finish(true);
  };

  source.origin.addEventListener("pointermove", move);
  source.origin.addEventListener("pointerup", up);
  source.origin.addEventListener("pointercancel", cancel);
  source.origin.addEventListener("keydown", escape);
}

// While a drag is under way, stop the finger from scrolling the page as well.
document.addEventListener(
  "touchmove",
  (event) => {
    if (document.body.classList.contains("is-dragging")) event.preventDefault();
  },
  { passive: false },
);

// A long press on a card would open the phone's context menu / text callout; the drag uses it instead.
week.addEventListener("contextmenu", (event) => {
  if ((event.target as HTMLElement).closest(".lesson")) event.preventDefault();
});

/** Scrolls the page when dragging near the top or bottom edge of the window. */
function autoScroll(y: number): void {
  const edge = 60;
  if (y < edge) window.scrollBy(0, -12);
  else if (y > window.innerHeight - edge) window.scrollBy(0, 12);
}

week.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const card = (event.target as HTMLElement).closest<HTMLButtonElement>(".lesson");
  const lesson = card && lessons.find((l) => l.id === card.dataset.id);
  if (!card || !lesson) return;
  const rect = card.getBoundingClientRect();
  startDragWatch(event, { duration: lesson.duration, lesson, origin: card, grabX: event.clientX - rect.left, grabY: event.clientY - rect.top });
});

document.querySelectorAll<HTMLButtonElement>(".chip").forEach((chip) => {
  const duration = Number(chip.dataset.duration);
  if (!isDuration(duration)) return;
  chip.addEventListener("pointerdown", (event) => {
    if (event.button === 0) startDragWatch(event, { duration, origin: chip, grabX: 0, grabY: 0 });
  });
  chip.addEventListener("click", () => {
    const placement = firstFreePlacement(duration);
    if (placement) openDialog({ mode: "new", placement });
    else showToast("This week is full — no free spot for that block.");
  });
});

/** Earliest open spot in the visible week for a block of `duration`, used when a chip is clicked. */
function firstFreePlacement(duration: Duration): Placement | null {
  // Start with the day on screen (phone layout), then the rest of the week.
  const order = [...visibleDates(), ...weekDates.filter((d) => !visibleDates().includes(d))];
  for (const date of order) {
    const start = firstFreeOn(date, duration);
    if (start !== null) return { date, start, duration };
  }
  return null;
}

// ---------- Keyboard ----------

week.addEventListener("keydown", (event) => {
  const card = (event.target as HTMLElement).closest<HTMLButtonElement>(".lesson");
  const lesson = card && lessons.find((l) => l.id === card.dataset.id);
  if (!lesson || document.body.classList.contains("is-dragging")) return;

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    void removeLessons([lesson], `Removed “${lesson.title}”.`);
    return;
  }

  const dayIndex = weekDates.indexOf(lesson.date);
  const moves: Record<string, Partial<Placement>> = {
    ArrowUp: { start: lesson.start - SLOT },
    ArrowDown: { start: lesson.start + SLOT },
    ArrowLeft: { date: weekDates[dayIndex - 1] },
    ArrowRight: { date: weekDates[dayIndex + 1] },
  };
  if (!(event.key in moves)) return;
  event.preventDefault();
  const moved = { ...lesson, ...moves[event.key] };
  if (moved.date && canPlace(moved, lessons, lesson.id)) {
    void storeLesson(moved);
  } else {
    card.classList.remove("bump");
    void card.offsetWidth; // restart the animation
    card.classList.add("bump");
  }
});

// ---------- Dialog ----------

type DialogRequest = { mode: "new"; placement: Placement } | { mode: "edit"; lesson: Lesson };
let editingId: string | null = null;

const field = <T extends HTMLElement>(name: string): T => form.elements.namedItem(name) as T;

function buildDialogControls(): void {
  const startSelect = field<HTMLSelectElement>("start");
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const minutes = timeOfSlot(slot);
    startSelect.add(new Option(formatTimeWithPeriod(minutes), String(minutes)));
  }

  const swatches = $<HTMLDivElement>("#swatches");
  for (const color of COLORS) {
    const label = document.createElement("label");
    label.className = `swatch color-${color}`;
    label.title = color[0].toUpperCase() + color.slice(1);
    const input = Object.assign(document.createElement("input"), { type: "radio", name: "color", value: color });
    input.setAttribute("aria-label", label.title);
    label.append(input);
    swatches.append(label);
  }
}

function setRadio(name: string, value: string): void {
  const input = form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
}

function openDialog(request: DialogRequest): void {
  form.reset();
  formError.textContent = "";
  const values: Omit<Lesson, "id"> =
    request.mode === "edit" ? request.lesson : { ...request.placement, title: "", notes: "", color: nextColor() };
  editingId = request.mode === "edit" ? request.lesson.id : null;

  $<HTMLHeadingElement>("#dialog-title").textContent = request.mode === "edit" ? "Edit lesson" : "New lesson";
  deleteButton.hidden = request.mode !== "edit";
  field<HTMLInputElement>("title").value = values.title;
  field<HTMLTextAreaElement>("notes").value = values.notes;
  setDialogDate(values.date);
  field<HTMLSelectElement>("start").value = String(values.start);
  setRadio("duration", String(values.duration));
  setRadio("color", values.color);

  dialog.showModal();
  field<HTMLInputElement>("title").focus();
}

function setDialogDate(date: string): void {
  field<HTMLInputElement>("date").value = date;
  $<HTMLSpanElement>("#date-field-text").textContent = mediumDate(date);
}

$<HTMLButtonElement>("#date-field").addEventListener("click", (event) => {
  openDatePicker({
    anchor: event.currentTarget as HTMLElement,
    value: field<HTMLInputElement>("date").value,
    isDisabled: (date) => !isSchoolDay(date),
    marks: lessonDates,
    onPick: (date) => {
      setDialogDate(date);
      formError.textContent = "";
    },
  });
});

dialog.addEventListener("close", closeDatePicker);

/** Rotates through the pastel colours so new lessons don't all look the same. */
function nextColor(): Color {
  return COLORS[lessons.length % COLORS.length];
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const title = String(data.get("title") ?? "").trim();
  const date = String(data.get("date") ?? "");
  const start = Number(data.get("start"));
  const duration = Number(data.get("duration"));
  const color = String(data.get("color"));

  if (!title) return showFormError("Give the lesson a title.", "title");
  if (!isISODate(date)) return showFormError("Pick a date.", "date-field");
  if (!isSchoolDay(date)) return showFormError("Lessons go on school days, Monday to Friday.", "date-field");
  if (!isDuration(duration) || !isColor(color)) return showFormError("Pick a length and a colour.");
  // The chosen date may be outside the visible week, so check against what's stored for that day.
  const sameDay = weekDates.includes(date) ? lessons : await lessonsOn(date);
  if (!canPlace({ date, start, duration }, sameDay, editingId ?? undefined)) {
    return showFormError("That time overlaps another lesson or runs past the end of the day.", "start");
  }

  const lesson: Lesson = { id: editingId ?? newId(), title, notes: String(data.get("notes") ?? "").trim(), date, start, duration, color };
  dialog.close();
  if (weekDates.includes(date)) {
    await storeLesson(lesson);
  } else {
    await saveLesson(lesson);
    void refreshBackupStatus();
    lessons = lessons.filter((l) => l.id !== lesson.id);
    await goToWeekOf(date);
    renderLessons(lesson.id);
    showToast(`Saved “${title}” on ${longDate(date)}.`);
  }
});

function showFormError(message: string, focusField?: string): void {
  formError.textContent = message;
  if (focusField) (field<HTMLElement>(focusField) ?? document.getElementById(focusField))?.focus();
}

$<HTMLButtonElement>("#cancel-dialog").addEventListener("click", () => dialog.close());
deleteButton.addEventListener("click", () => {
  const lesson = lessons.find((l) => l.id === editingId);
  dialog.close();
  if (lesson) void removeLessons([lesson], `Removed “${lesson.title}”.`);
});

// ---------- Delete, clear and undo ----------

let undoSnapshot: Lesson[] | null = null;
let toastTimer: number | undefined;

async function removeLessons(removed: Lesson[], message: string): Promise<void> {
  const ids = new Set(removed.map((l) => l.id));
  lessons = lessons.filter((l) => !ids.has(l.id));
  renderLessons();
  await deleteLessons([...ids]);
  void refreshBackupStatus();
  showToast(message, removed);
}

$<HTMLButtonElement>("#clear-week").addEventListener("click", () => {
  if (lessons.length === 0) return showToast("This week is already empty.");
  if (!confirm(`Remove all ${lessons.length} lessons from ${periodLabel(view)}?`)) return;
  void removeLessons([...lessons], "Cleared the week.");
});

function showToast(message: string, snapshot?: Lesson[]): void {
  undoSnapshot = snapshot ?? null;
  $<HTMLSpanElement>("#toast-text").textContent = message;
  $<HTMLButtonElement>("#toast-undo").hidden = !snapshot;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 6000);
}

$<HTMLButtonElement>("#toast-undo").addEventListener("click", async () => {
  const snapshot = undoSnapshot;
  undoSnapshot = null;
  toast.hidden = true;
  if (!snapshot) return;
  await restoreLessons(snapshot);
  await render();
  void refreshBackupStatus();
});

// ---------- Start ----------

buildDialogControls();
const moved = await migrateLegacyStorage();
initBackupPanel();
await render();
if (moved) showToast(`Moved ${moved} saved lesson${moved === 1 ? "" : "s"} into this week.`);
