// A pastel calendar popover for choosing a date. One shared instance, opened next to the control that asked.
// Uses the Popover API (top layer, click-outside and Escape close it) and a roving tabindex grid:
// arrows move a day/week, Home/End the week, PageUp/PageDown a month (Shift: a year), Enter picks.
import { dateForKey, isSchoolDay, longDate, monthGrid, monthLabel, today, weekdayShort } from "./dates.js";

export interface PickerOptions {
  /** The control the picker opens from; focus returns here on close. */
  anchor: HTMLElement;
  /** The selected date ("YYYY-MM-DD"). */
  value: string;
  /** Called with the chosen date; the picker closes itself. */
  onPick(date: string): void;
  /** Dates that can be seen but not chosen (e.g. weekends). */
  isDisabled?(date: string): boolean;
  /** Dates to mark with a dot (e.g. days with lessons), loaded per visible grid. */
  marks?(from: string, to: string): Promise<Set<string>>;
}

let popover: HTMLDivElement | null = null;
let options: PickerOptions | null = null;
let shown = { year: 0, month: 0 };
let focusDate = "";

const yearOf = (date: string): number => Number(date.slice(0, 4));
const monthOf = (date: string): number => Number(date.slice(5, 7));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function ensurePopover(): HTMLDivElement {
  if (popover) return popover;
  popover = el("div", "datepicker");
  popover.popover = "auto";
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-modal", "false");
  popover.setAttribute("aria-label", "Choose a date");
  popover.addEventListener("toggle", (event) => {
    if ((event as ToggleEvent).newState === "closed") {
      const anchor = options?.anchor;
      anchor?.setAttribute("aria-expanded", "false");
      options = null;
      // Return focus to the anchor unless the user clicked another control on purpose.
      const active = document.activeElement;
      const lost = !active || active === document.body || active instanceof HTMLDialogElement || popover!.contains(active);
      if (anchor && lost) anchor.focus();
    }
  });
  popover.addEventListener("keydown", onKeydown);
  popover.addEventListener("click", onClick);
  return popover;
}

export function openDatePicker(next: PickerOptions): void {
  const pop = ensurePopover();
  if (pop.matches(":popover-open")) pop.hidePopover();

  options = next;
  focusDate = next.value;
  shown = { year: yearOf(next.value), month: monthOf(next.value) };

  // A modal <dialog> makes everything outside it inert, so the picker must live inside the open dialog.
  const host = next.anchor.closest("dialog") ?? document.body;
  if (pop.parentElement !== host) host.append(pop);

  render();
  pop.showPopover();
  next.anchor.setAttribute("aria-expanded", "true");
  position(pop, next.anchor);
  focusDay();
}

export function closeDatePicker(): void {
  if (popover?.matches(":popover-open")) popover.hidePopover();
}

function render(): void {
  if (!popover || !options) return;
  const { year, month } = shown;
  const current = options;
  const now = today();

  const header = el("div", "dp-header");
  const prev = el("button", "dp-nav", "‹");
  prev.type = "button";
  prev.dataset.step = "-1";
  prev.setAttribute("aria-label", "Previous month");
  const title = el("div", "dp-title", monthLabel(year, month));
  title.setAttribute("aria-live", "polite");
  const next = el("button", "dp-nav", "›");
  next.type = "button";
  next.dataset.step = "1";
  next.setAttribute("aria-label", "Next month");
  header.append(prev, title, next);

  const grid = el("div", "dp-grid");
  grid.setAttribute("role", "grid");
  grid.setAttribute("aria-label", monthLabel(year, month));
  const weeks = monthGrid(year, month);

  const head = el("div", "dp-row");
  head.setAttribute("role", "row");
  for (const date of weeks[0]) {
    const cell = el("span", "dp-weekday", weekdayShort(date).slice(0, 2));
    cell.setAttribute("role", "columnheader");
    cell.setAttribute("aria-label", weekdayShort(date));
    head.append(cell);
  }
  grid.append(head);

  for (const week of weeks) {
    const row = el("div", "dp-row");
    row.setAttribute("role", "row");
    for (const date of week) {
      const cell = el("span");
      cell.setAttribute("role", "gridcell");
      const day = el("button", "dp-day", String(Number(date.slice(8))));
      day.type = "button";
      day.dataset.date = date;
      day.tabIndex = date === focusDate ? 0 : -1;
      day.setAttribute("aria-label", longDate(date));
      day.classList.toggle("other-month", monthOf(date) !== month);
      day.classList.toggle("weekend", !isSchoolDay(date));
      if (date === current.value) {
        day.classList.add("selected");
        day.setAttribute("aria-selected", "true");
      }
      if (date === now) {
        day.classList.add("today");
        day.setAttribute("aria-current", "date");
      }
      if (current.isDisabled?.(date)) {
        day.classList.add("disabled");
        day.setAttribute("aria-disabled", "true");
      }
      cell.append(day);
      row.append(cell);
    }
    grid.append(row);
  }

  const footer = el("div", "dp-footer");
  const todayButton = el("button", "dp-today", "Today");
  todayButton.type = "button";
  todayButton.dataset.today = "";
  const hint = el("span", "dp-hint", current.isDisabled ? "Weekends are greyed out" : "");
  footer.append(hint, todayButton);

  popover.replaceChildren(header, grid, footer);

  if (current.marks) {
    const first = weeks[0][0];
    const last = weeks.at(-1)!.at(-1)!;
    void current.marks(first, last).then((marked) => {
      if (options !== current || shown.year !== year || shown.month !== month) return; // moved on meanwhile
      popover!.querySelectorAll<HTMLButtonElement>(".dp-day").forEach((b) => {
        if (marked.has(b.dataset.date!)) {
          b.classList.add("marked");
          b.setAttribute("aria-label", `${longDate(b.dataset.date!)}, has lessons`);
        }
      });
    });
  }
}

/** Shows the month holding `date`, re-rendering only if it changed, and focuses that day. */
function moveFocus(date: string): void {
  focusDate = date;
  if (yearOf(date) !== shown.year || monthOf(date) !== shown.month) {
    shown = { year: yearOf(date), month: monthOf(date) };
    render();
  } else {
    popover?.querySelectorAll<HTMLButtonElement>(".dp-day").forEach((b) => (b.tabIndex = b.dataset.date === date ? 0 : -1));
  }
  focusDay();
}

function focusDay(): void {
  popover?.querySelector<HTMLButtonElement>(`.dp-day[data-date="${focusDate}"]`)?.focus();
}

function pick(date: string): void {
  if (!options || options.isDisabled?.(date)) return;
  const { onPick } = options;
  closeDatePicker();
  onPick(date);
}

function onClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  const day = target.closest<HTMLButtonElement>(".dp-day");
  if (day) return pick(day.dataset.date!);

  const nav = target.closest<HTMLButtonElement>(".dp-nav");
  if (nav) {
    // Same as PageUp/PageDown (keeps the day of the month), but focus stays on the arrow for repeat clicks.
    const step = nav.dataset.step!;
    focusDate = dateForKey(focusDate, step === "1" ? "PageDown" : "PageUp")!;
    shown = { year: yearOf(focusDate), month: monthOf(focusDate) };
    render();
    popover!.querySelector<HTMLButtonElement>(`.dp-nav[data-step="${step}"]`)?.focus();
    return;
  }

  if (target.closest("[data-today]")) {
    const now = today();
    if (options?.isDisabled?.(now)) moveFocus(now);
    else pick(now);
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    // Handle Escape here and cancel it, so it closes only the picker and never the lesson dialog behind it.
    event.preventDefault();
    event.stopPropagation();
    closeDatePicker();
    return;
  }
  const day = (event.target as HTMLElement).closest<HTMLButtonElement>(".dp-day");
  if (!day) return;
  const next = dateForKey(day.dataset.date!, event.key, event.shiftKey);
  if (!next) return;
  event.preventDefault();
  moveFocus(next);
}

/** Places the popover under the anchor (or above it when there's no room), kept inside the window. */
function position(pop: HTMLElement, anchor: HTMLElement): void {
  const gap = 6;
  const margin = 8;
  const a = anchor.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  let top = a.bottom + gap;
  if (top + p.height > window.innerHeight - margin && a.top - gap - p.height > margin) top = a.top - gap - p.height;
  let left = a.left + a.width / 2 - p.width / 2;
  left = Math.min(Math.max(left, margin), window.innerWidth - p.width - margin);
  pop.style.top = `${Math.max(top, margin)}px`;
  pop.style.left = `${left}px`;
}
