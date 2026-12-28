// INPUT: saved tasks, days, and time zones
// OUTPUT: normalized tasks, their occurrences, and moments as clock times
// EFFECT: Gives all server messages the same date and repeat rules
const formatterCache = new Map();

// INPUT: timestamp plus IANA timezone
// OUTPUT: localized date parts
// EFFECT: Converts UTC runtime timestamps into the subscription-local wall clock used for due-notification checks
function getLocalDateParts(date, timeZone) {
  const cacheKey = timeZone || 'UTC';
  if (!formatterCache.has(cacheKey)) {
    formatterCache.set(
      cacheKey,
      new Intl.DateTimeFormat('en-CA', {
        timeZone: cacheKey,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
    );
  }

  const formatter = formatterCache.get(cacheKey);
  const formattedParts = formatter.formatToParts(date);
  const entries = Object.fromEntries(
    formattedParts
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value])
  );
  const year = Number(entries.year);
  const month = Number(entries.month);
  const day = Number(entries.day);
  const hour = Number(entries.hour);
  const minute = Number(entries.minute);

  return {
    ymd: `${entries.year}-${entries.month}-${entries.day}`,
    year,
    month,
    day,
    hour,
    minute,
    minuteOfDay: hour * 60 + minute,
  };
}

// INPUT: raw task record
// OUTPUT: normalized task structure
// EFFECT: Aligns backend notification checks with the same repeat and completion semantics used by the planner UI
function normalizeTask(source) {
  const task = { ...source };
  for (const field of ['date', 'beginDate', 'endDate', 'deadline']) {
    const parts = typeof task[field] === 'string' && /^\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(task[field]);
    if (parts) task[field] = [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-');
  }
  const beginDate = task.beginDate ?? task.date ?? normalizeLegacyPermanentBeginDate(task);
  const recurrence = normalizeRecurrence(task, beginDate);
  const type = recurrence.frequency === 'NONE' ? 'ONCE' : 'RECURRING';

  return {
    ...task,
    type,
    beginDate,
    date: type === 'ONCE' ? beginDate?.slice(0, 10) : undefined,
    recurrence,
    completedAt: type === 'ONCE' ? normalizeLegacyCompletedAt(task) : null,
  };
}

function repeatZone(task, user) {
  return task.type === 'RECURRING' && (task.timeMode ?? user.repeatTimes) === 'follow'
    ? task.timeZone ?? user.repeatTimeZone : null;
}

function moment(date, time, zone) {
  const wall = Date.parse(`${date}T${time.padStart(5, '0')}:00Z`);
  const at = ms => {
    const p = getLocalDateParts(new Date(ms), zone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  const day = 86400000;
  const offset = ms => at(ms) - ms;
  const first = wall - offset(wall - day);
  if (at(first) === wall) return first;
  const second = wall - offset(wall + day);
  return at(second) === wall ? second : first;
}

function startMoment(task) {
  const date = task.date ?? task.beginDate;
  if (task.type !== 'ONCE' || task.date === null || !date || !task.timeZone || task.timeMode === 'keep' ||
      typeof task.startTime !== 'string' || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(task.startTime)) return null;
  try {
    return moment(date, task.startTime, task.timeZone);
  } catch {
    return null;
  }
}

function normalizeLegacyCompletedAt(task) {
  if (task.completedAt) return task.completedAt;
  if (task.done) return task.updatedAt ?? task.createdAt ?? new Date().toISOString();
  return null;
}

function normalizeLegacyPermanentBeginDate(task) {
  if (task.type !== 'PERMANENT') return task.beginDate;
  const created = new Date(task.createdAt ?? Date.now());
  const baseDate = Number.isFinite(created.getTime()) ? created : new Date();
  if (!Number.isInteger(task.weekday) || task.weekday < 1 || task.weekday > 7) return toYmd(baseDate);
  const cursor = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  while (weekdayISO(cursor) !== task.weekday) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return toYmd(cursor);
}

function normalizeRecurrence(task, beginDate) {
  if (task.recurrence) {
    const frequency = task.recurrence.frequency ?? 'NONE';
    return {
      frequency,
      interval: clampInterval(task.recurrence.interval),
      weekdays:
        frequency === 'WEEKLY'
          ? uniqueSortedNumbers(
              task.recurrence.weekdays?.length
                ? task.recurrence.weekdays
                : inferWeeklyDays(task, beginDate)
            )
          : undefined,
      monthDays:
        frequency === 'MONTHLY'
          ? uniqueSortedNumbers(
              task.recurrence.monthDays?.length
                ? task.recurrence.monthDays
                : inferMonthlyDays(beginDate)
            )
          : undefined,
      until: task.recurrence.until ?? null,
    };
  }

  if (task.type === 'PERMANENT') {
    return {
      frequency: 'WEEKLY',
      interval: 1,
      weekdays: uniqueSortedNumbers(inferWeeklyDays(task, beginDate)),
      until: null,
    };
  }

  return {
    frequency: 'NONE',
    interval: 1,
    until: null,
  };
}

function inferWeeklyDays(task, beginDate) {
  if (typeof task.weekday === 'number') return [task.weekday];
  if (beginDate) return [weekdayISO(parseYmd(beginDate))];
  return [weekdayISO(new Date())];
}

function inferMonthlyDays(beginDate) {
  return [parseYmd(beginDate ?? toYmd(new Date())).getUTCDate()];
}

function clampInterval(interval) {
  const value = Number(interval ?? 1);
  if (Number.isNaN(value)) return 1;
  return Math.min(10, Math.max(1, value));
}

function uniqueSortedNumbers(values) {
  return [...new Set((values ?? []).filter((value) => Number.isFinite(value)))].sort((left, right) => left - right);
}

function isScheduleOnly(task) {
  return task.trackCompletion === false;
}

function getTaskOccurrence(task, dateYmd) {
  if (!matchesRecurrence(task, dateYmd)) return null;
  const overrides = task.occurrenceOverrides;
  const override = overrides instanceof Map ? overrides.get(dateYmd) : overrides?.[dateYmd];
  if (override?.deleted || (override?.completedAt && !isScheduleOnly(task))) return null;
  if (!override) return task;
  const title = typeof override.title === 'string' && override.title.slice(0, 500).trim()
    ? override.title
    : task.title;
  return { ...task, ...override, title, completedAt: override.completedAt ?? null, deleted: undefined };
}

function matchesRecurrence(task, dateYmd) {
  const recurrence = task.recurrence;
  const beginDate = task.beginDate;
  if (!recurrence || !beginDate) return false;

  const targetIndex = dayIndex(dateYmd);
  const startIndex = dayIndex(beginDate);
  if (targetIndex < startIndex) return false;
  if (recurrence.until && targetIndex > dayIndex(recurrence.until)) return false;

  if (recurrence.frequency === 'DAILY') {
    return (targetIndex - startIndex) % (recurrence.interval ?? 1) === 0;
  }

  if (recurrence.frequency === 'WEEKLY') {
    const weekDiff = Math.floor((targetIndex - startIndex) / 7);
    return weekDiff % (recurrence.interval ?? 1) === 0 && (recurrence.weekdays ?? []).includes(weekdayISO(parseYmd(dateYmd)));
  }

  if (recurrence.frequency === 'MONTHLY') {
    const startDate = parseYmd(beginDate);
    const targetDate = parseYmd(dateYmd);
    const monthDiff =
      targetDate.getUTCFullYear() * 12 +
      targetDate.getUTCMonth() -
      (startDate.getUTCFullYear() * 12 + startDate.getUTCMonth());
    return monthDiff % (recurrence.interval ?? 1) === 0 && (recurrence.monthDays ?? []).includes(targetDate.getUTCDate());
  }

  if (recurrence.frequency === 'YEARLY') {
    const startDate = parseYmd(beginDate);
    const targetDate = parseYmd(dateYmd);
    return (
      (targetDate.getUTCFullYear() - startDate.getUTCFullYear()) % (recurrence.interval ?? 1) === 0 &&
      targetDate.getUTCMonth() === startDate.getUTCMonth() &&
      targetDate.getUTCDate() === startDate.getUTCDate()
    );
  }

  return false;
}

function parseYmd(dateYmd) {
  const [year, month, day] = String(dateYmd).slice(0, 10)
    .split('-')
    .map((value) => Number(value));
  return new Date(Date.UTC(year, month - 1, day));
}

function toYmd(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return date.toISOString().slice(0, 10);
}

function dayIndex(dateYmd) {
  return Math.floor(parseYmd(dateYmd).getTime() / (24 * 60 * 60 * 1000));
}

function weekdayISO(date) {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

module.exports = {
  dayIndex,
  getLocalDateParts,
  getTaskOccurrence,
  isScheduleOnly,
  matchesRecurrence,
  moment,
  normalizeTask,
  repeatZone,
  startMoment,
  toYmd,
};
