// Month and Year views: read-only overviews. Clicking a day opens its week.
import { isSchoolDay, longDate, monthGrid, monthName, weekdayShort } from "./dates.js";
import { routeHash } from "./route.js";
import { formatTime, type Lesson } from "./schedule.js";

const MAX_PILLS = 3;

/** Any date in a week opens that week; parseRoute moves it back to the Monday. */
const weekLink = (date: string): string => `#/week/${date}`;

const countLabel = (n: number): string => (n === 0 ? "no lessons" : n === 1 ? "1 lesson" : `${n} lessons`);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function byDate(lessons: readonly Lesson[]): Map<string, Lesson[]> {
  const map = new Map<string, Lesson[]>();
  for (const lesson of lessons) map.set(lesson.date, [...(map.get(lesson.date) ?? []), lesson]);
  return map;
}

/** A month calendar, Monday to Sunday, with up to three lesson pills per day. */
export function renderMonth(container: HTMLElement, year: number, month: number, lessons: readonly Lesson[], today: string): void {
  const grid = monthGrid(year, month);
  const lessonsByDate = byDate(lessons);
  const table = el("div", "month-grid");
  table.setAttribute("role", "grid");

  const head = el("div", "month-row month-head");
  head.setAttribute("role", "row");
  for (const date of grid[0]) {
    const cell = el("div", "month-weekday", weekdayShort(date));
    cell.setAttribute("role", "columnheader");
    head.append(cell);
  }
  table.append(head);

  for (const week of grid) {
    const row = el("div", "month-row");
    row.setAttribute("role", "row");
    for (const date of week) {
      const dayLessons = lessonsByDate.get(date) ?? [];
      const cell = el("a", "month-day");
      cell.setAttribute("role", "gridcell");
      cell.href = weekLink(date);
      cell.classList.toggle("other-month", Number(date.slice(5, 7)) !== month);
      cell.classList.toggle("weekend", !isSchoolDay(date));
      if (date === today) {
        cell.classList.add("today");
        cell.setAttribute("aria-current", "date");
      }
      cell.setAttribute("aria-label", `${longDate(date)}, ${countLabel(dayLessons.length)}. Open this week.`);
      cell.append(el("span", "day-number", String(Number(date.slice(8)))));

      for (const lesson of dayLessons.slice(0, MAX_PILLS)) {
        const pill = el("span", `pill color-${lesson.color}`);
        pill.append(el("span", "pill-time", formatTime(lesson.start)), document.createTextNode(` ${lesson.title}`));
        cell.append(pill);
      }
      if (dayLessons.length > MAX_PILLS) cell.append(el("span", "more", `+${dayLessons.length - MAX_PILLS} more`));
      // Phones are too narrow for pills: CSS swaps them for one coloured dot per lesson.
      if (dayLessons.length) {
        const dots = el("span", "day-dots");
        dots.setAttribute("aria-hidden", "true");
        for (const lesson of dayLessons.slice(0, 4)) dots.append(el("span", `dot color-${lesson.color}`));
        cell.append(dots);
      }
      row.append(cell);
    }
    table.append(row);
  }
  container.replaceChildren(table);
}

/** Twelve mini months. Days with lessons are tinted; month names open the month. */
export function renderYear(container: HTMLElement, year: number, lessons: readonly Lesson[], today: string): void {
  const counts = new Map<string, number>();
  for (const lesson of lessons) counts.set(lesson.date, (counts.get(lesson.date) ?? 0) + 1);

  const months = el("div", "year-grid");
  for (let month = 1; month <= 12; month++) {
    const card = el("div", "mini-month");
    const title = el("a", "mini-title", monthName(month));
    title.href = routeHash({ kind: "month", year, month });
    card.append(title);

    const days = el("div", "mini-days");
    const grid = monthGrid(year, month);
    for (const date of grid[0]) days.append(el("span", "mini-weekday", weekdayShort(date).slice(0, 2)));
    for (const date of grid.flat()) {
      if (Number(date.slice(5, 7)) !== month) {
        days.append(el("span", "mini-blank"));
        continue;
      }
      const count = counts.get(date) ?? 0;
      const day = el("a", "mini-day", String(Number(date.slice(8))));
      day.href = weekLink(date);
      day.classList.toggle("weekend", !isSchoolDay(date));
      day.classList.toggle("busy", count > 0);
      day.classList.toggle("very-busy", count >= 4);
      if (date === today) {
        day.classList.add("today");
        day.setAttribute("aria-current", "date");
      }
      day.setAttribute("aria-label", `${longDate(date)}, ${countLabel(count)}`);
      days.append(day);
    }
    card.append(days);
    months.append(card);
  }
  container.replaceChildren(months);
}
