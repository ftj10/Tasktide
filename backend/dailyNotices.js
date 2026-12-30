// INPUT: the saved tasks of one account, a day, and the time zone of a device
// OUTPUT: what the morning and evening messages name, and their texts
// EFFECT: Follows the rules of the Plan page; both sides pass tests/fixtures/daily-notices.json
const { stripNoteMarkup } = require('./noteMarkup');
const {
  dayIndex, getLocalDateParts, isScheduleOnly, matchesRecurrence, moment, normalizeTask, repeatZone, startMoment, toYmd,
} = require('./taskDates');

const DAY = 86400000;
const CLOCK = /^([01]?\d|2[0-3]):[0-5]\d$/;
const segmenter = new Intl.Segmenter();
const addDays = (date, days) => toYmd(Date.parse(date) + days * DAY);

function shownSchedule(task, zone) {
  const { timeZone, startTime, endTime } = task;
  const end = task.endDate?.slice(0, 10);
  const last = end > task.date ? end : task.date;
  const saved = { date: task.date, endDate: last, startTime };
  if (!timeZone || timeZone === zone || (endTime && endTime !== '24:00' && !CLOCK.test(endTime))) return saved;
  const start = startMoment(task);
  if (start === null) return saved;
  const local = ms => {
    const { ymd, hour, minute } = getLocalDateParts(new Date(ms), zone);
    return { date: ymd, time: [hour, minute].map(value => String(value).padStart(2, '0')).join(':') };
  };
  const first = local(start);
  return {
    date: first.date, startTime: first.time,
    endDate: endTime ? local(moment(last, endTime, timeZone)).date : addDays(last, dayIndex(first.date) - dayIndex(task.date)),
  };
}

// INPUT: a repeating task and a range of days in the time zone of the device
// OUTPUT: its repetitions in that range, the latest first
// EFFECT: none
function* shownRepetitions(task, first, last, zone, user) {
  const source = repeatZone(task, user);
  const overrides = task.occurrenceOverrides ?? {};
  const moves = source && source !== zone && (task.startTime || Object.keys(overrides).length);
  const earliest = addDays(first, moves ? -2 : 0);
  for (let day = addDays(last, moves ? 2 : 0); day >= earliest; day = addDays(day, -1)) {
    if (!matchesRecurrence(task, day)) continue;
    const item = { ...task, ...overrides[day], day };
    if (moves && item.startTime) {
      const shown = shownSchedule({ ...item, type: 'ONCE', date: day, endDate: day, timeZone: source, timeMode: 'follow' }, zone);
      Object.assign(item, { day: shown.date, startTime: shown.startTime });
    }
    if (item.day >= first && item.day <= last) yield item;
  }
}

function compareRows(a, b) {
  return a.day.localeCompare(b.day)
    || (a.startTime || '99').localeCompare(b.startTime || '99')
    || (a.emergency ?? 5) - (b.emergency ?? 5)
    || new Date(a.createdAt) - new Date(b.createdAt)
    || a.id.localeCompare(b.id);
}

// INPUT: saved tasks, a day, the time zone of the device, and the account's rule for repeating tasks
// OUTPUT: the tasks of today, deadlines ahead, all-day things, and the number overdue
// EFFECT: none; a damaged task is left out
function collectDay(tasks, today, zone, user = {}) {
  const day = { today: [], ahead: [], allDay: [], overdue: 0 };
  for (const raw of tasks ?? []) {
    try {
      if (!raw || raw.deletedAt) continue;
      const task = normalizeTask(raw);
      if (task.type === 'RECURRING') {
        if (isScheduleOnly(task)) {
          const { frequency, interval, weekdays } = task.recurrence;
          if (interval === 1 && (frequency === 'DAILY' || (frequency === 'WEEKLY' && weekdays.length === 7))) continue;
          day.allDay.push(...[...shownRepetitions(task, today, today, zone, user)].filter(item => !item.deleted && !item.startTime));
          continue;
        }
        let missed;
        let current;
        for (const item of shownRepetitions(task, addDays(today, -30), today, zone, user)) {
          const open = !item.deleted && !item.completedAt;
          missed ??= open;
          if (item.day < today) break;
          if (open) current = item;
        }
        if (current) day.today.push(current);
        else if (missed) day.overdue += 1;
        continue;
      }
      const planned = raw.date === null || raw.date === '' || !task.date ? null : shownSchedule(task, zone);
      if (planned && isScheduleOnly(task)) {
        if (planned.date === today && !planned.startTime) day.allDay.push({ ...task, day: today });
        continue;
      }
      if (task.completedAt) continue;
      const deadline = task.deadline ? task.deadline.slice(0, 10) : null;
      const first = planned?.date ?? deadline;
      if (!first) continue;
      const last = planned?.endDate ?? first;
      const left = deadline && task.deadlineNotice !== -1 ? dayIndex(deadline) - dayIndex(today) : undefined;
      const row = { ...task, startTime: planned?.startTime, day: last < today ? last : first, due: left === 0, left };
      if (left === 0 || (first <= today && last >= today)) day.today.push(row);
      else if (last < today && last >= addDays(today, -30)) day.overdue += 1;
      if (left === 1 || (left > 1 && left === task.deadlineNotice)) day.ahead.push(row);
    } catch {
      continue;
    }
  }
  day.today.sort((a, b) => !!b.due - !!a.due || compareRows(a, b));
  day.ahead.sort((a, b) => a.left - b.left || compareRows(a, b));
  day.allDay.sort(compareRows);
  return day;
}

const TEXTS = {
  en: {
    morning: count => `${count} ${count === 1 ? 'task' : 'tasks'} today`,
    evening: count => `${count} ${count === 1 ? 'task' : 'tasks'} still open today`,
    due: name => `${name} (due today)`,
    ahead: (days, names) => days === 1 ? `Due tomorrow: ${names}` : `Due in ${days} days: ${names}`,
    allDay: names => `All day: ${names}`,
    overdue: count => `${count} overdue`,
    more: count => ` and ${count} more`,
    comma: ', ', separator: ' · ', untitled: 'Untitled task',
  },
  zh: {
    morning: count => `今天有 ${count} 项任务`,
    evening: count => `今天还有 ${count} 项任务未完成`,
    due: name => `${name}（今天截止）`,
    ahead: (days, names) => days === 1 ? `明天截止：${names}` : `${days} 天后截止：${names}`,
    allDay: names => `全天：${names}`,
    overdue: count => `${count} 项已逾期`,
    more: count => `，还有 ${count} 项`,
    comma: '、', separator: '；', untitled: '未命名任务',
  },
};

function nameOf(title, text) {
  const plain = stripNoteMarkup(typeof title === 'string' ? title.slice(0, 500) : '').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(plain)) return text.untitled;
  const signs = Array.from(segmenter.segment(plain), item => item.segment);
  let name = '';
  for (const sign of signs.slice(0, 60)) {
    if (name.length + sign.length > 120) break;
    name += sign;
  }
  return name === plain ? plain : name.trimEnd() + '…';
}

// INPUT: the result of collectDay, "morning" or "evening", and a language
// OUTPUT: title and body, or null when there is nothing to say
// EFFECT: none
function writeDay(day, kind, locale) {
  const text = TEXTS[locale] ?? TEXTS.en;
  const more = count => count > 0 ? text.more(count) : '';
  const list = (rows, size) => rows.slice(0, size)
    .map(row => row.due ? text.due(nameOf(row.title, text)) : nameOf(row.title, text)).join(text.comma) + more(rows.length - size);
  if (kind === 'evening') return day.today.length ? { title: text.evening(day.today.length), body: list(day.today, 3) } : null;

  const named = day.today.filter(row => !day.ahead.includes(row));
  const shown = day.ahead.slice(0, 2);
  const ahead = [...new Set(shown.map(row => row.left))]
    .map(left => text.ahead(left, list(shown.filter(row => row.left === left), 2))).join(text.separator) + more(day.ahead.length - 2);
  const allDay = day.allDay.length ? text.allDay(list(day.allDay, 2)) : '';
  const title = day.today.length ? text.morning(day.today.length) : ahead || allDay;
  if (!title) return null;
  const last = [(day.today.length || ahead) && allDay, day.overdue && text.overdue(day.overdue)].filter(Boolean).join(text.separator);
  return { title, body: [named.length && list(named, 3), day.today.length && ahead, last].filter(Boolean).join('\n') };
}

module.exports = { collectDay, writeDay };
