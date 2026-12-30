// INPUT: Day.js dates from planner pages and dialogs
// OUTPUT: shared date formatting and weekday helpers
// EFFECT: Keeps date math consistent across temporary and permanent task features
import dayjs from "dayjs";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?<name>jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const WEEKDAY = "^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?[\\s,]+)?";
const DAY = "(?<day>\\d{1,2})(?:st|nd|rd|th)?";
const GAP = "[\\s,-]+";
const DATE_FORMATS = [
  /^(?<year>\d{4})([-/.])(?<month>\d{1,2})\2(?<day>\d{1,2})(?!\d)/,
  /^(?<year>\d{4})(?<month>\d{2})(?<day>\d{2})(?!\d)/,
  /^(?<month>\d{1,2})([-/.])(?<day>\d{1,2})\2(?<year>\d{4}|\d{2})(?!\d)/,
  new RegExp(`${WEEKDAY}${MONTH}${GAP}${DAY}${GAP}(?<year>\\d{4})(?!\\d)`, "i"),
  new RegExp(`${WEEKDAY}${DAY}${GAP}${MONTH}${GAP}(?<year>\\d{4})(?!\\d)`, "i"),
  new RegExp(`^(?<year>\\d{4})${GAP}${MONTH}${GAP}${DAY}(?!\\d)`, "i"),
  new RegExp(`^(?<day>\\d{1,2})-${MONTH}-(?<year>\\d{2})(?!\\d)`, "i"),
];

// INPUT: Day.js date
// OUTPUT: YYYY-MM-DD string
// EFFECT: Normalizes planner dates for storage, routing, and comparisons
export function ymd(d: dayjs.Dayjs) {
  return d.format("YYYY-MM-DD");
}

// INPUT: possible date text
// OUTPUT: whether it is a real YYYY-MM-DD date
// EFFECT: Applies the server's date rule before a task is saved
export function isYmd(value?: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && ymd(dayjs(value)) === value);
}

// INPUT: possible date text, such as 2026-5-1 or 2026-05-01T23:59
// OUTPUT: YYYY-MM-DD string, or null when no date can be read
// EFFECT: Keeps loosely written dates from imports and older tasks usable; with alone, refuses text that goes on with more numbers than a time, such as a range
export function toYmd(value?: string | null, alone = false) {
  const text = value?.trim() ?? "";
  const match = DATE_FORMATS.map(format => format.exec(text)).find(Boolean);
  const parts = match?.groups;
  if (!parts) return null;
  if (alone && /\d/.test(text.slice(match[0].length).replace(/^[T ]\d{1,2}:\d{2}[\d:.+-]*/, ""))) return null;
  const year = Number(parts.year.length === 2 ? "20" + parts.year : parts.year);
  const month = parts.name ? MONTHS.indexOf(parts.name.slice(0, 3).toLowerCase()) + 1 : Number(parts.month);
  const day = Number(parts.day);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = ymd(dayjs(new Date(year, month - 1, day)));
  return isYmd(date) ? date : null;
}

// INPUT: Day.js date
// OUTPUT: ISO weekday number
// EFFECT: Maps calendar dates into the recurring-task weekday feature
export function weekdayISO(d: dayjs.Dayjs) {
  const dow = d.day();
  return dow === 0 ? 7 : dow;
}

// INPUT: Day.js date
// OUTPUT: Monday week-start string in YYYY-MM-DD format
// EFFECT: Anchors week-based planner features to a shared Monday start
export function weekStartMonday(d: dayjs.Dayjs) {
  const iso = weekdayISO(d);
  return ymd(d.subtract(iso - 1, "day"));
}

export function formatPlanDate(locale: string | undefined, today: string, start: string, end = start) {
  const year = [start, end].some(day => day.slice(0, 4) !== today.slice(0, 4)) ? "numeric" : undefined;
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year })
    .formatRange(new Date(start + "T12:00"), new Date(end + "T12:00"));
}

export function formatTaskTime(value: string, locale?: string) {
  const date = new Date("2000-01-01T" + value);
  return Number.isNaN(date.getTime()) ? value :
    new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date);
}
