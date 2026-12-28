// INPUT: push-enabled users, saved tasks, and scheduler timestamps
// OUTPUT: due-notification dispatch helpers and scheduler controls
// EFFECT: Sends daily and timed-task push notifications from the backend so alerts work on desktop browsers and supported mobile installs
const { stripNoteMarkup } = require('./noteMarkup');
const Task = require('./models/Task');
const User = require('./models/User');
const { sendWebPushNotification } = require('./pushNotifications');

const DEFAULT_NOTIFICATION_INTERVAL_MS = 60 * 1000;
const NOTIFICATION_HISTORY_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;
const DAILY_NOTIFICATION_HOURS = [10, 21];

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

// INPUT: previous and current localized date parts plus a target date and minute
// OUTPUT: crossing flag
// EFFECT: Detects whether the scheduler window crossed a local wall-clock minute even when the minute boundary spans midnight
function crossedLocalMinute(previousParts, currentParts, targetYmd, targetMinuteOfDay) {
  if (previousParts.ymd === currentParts.ymd) {
    if (targetYmd !== currentParts.ymd) return false;
    return previousParts.minuteOfDay < targetMinuteOfDay && targetMinuteOfDay <= currentParts.minuteOfDay;
  }

  if (targetYmd === previousParts.ymd) {
    return previousParts.minuteOfDay < targetMinuteOfDay;
  }

  if (targetYmd === currentParts.ymd) {
    return targetMinuteOfDay <= currentParts.minuteOfDay;
  }

  return false;
}

// INPUT: current timestamp plus stored notification history rows
// OUTPUT: bounded notification history
// EFFECT: Keeps subscription-side deduplication state limited to the same three-day retention window used by planner notification history
function pruneNotificationHistory(entries, now) {
  const cutoffTime = now.getTime() - NOTIFICATION_HISTORY_RETENTION_MS;
  return (entries ?? []).filter((entry) => {
    const firedTime = new Date(entry.firedAt).getTime();
    return Number.isFinite(firedTime) && firedTime >= cutoffTime;
  });
}

// INPUT: history rows plus notification id
// OUTPUT: dedupe flag
// EFFECT: Prevents the scheduler from re-sending the same daily or task notification for one subscription
function hasNotificationHistoryEntry(entries, notificationId) {
  return (entries ?? []).some((entry) => entry.id === notificationId);
}

// INPUT: previous and next notification history rows
// OUTPUT: equality flag
// EFFECT: Detects bounded-history changes even when pruning and new writes keep the same array length
function areNotificationHistoriesEqual(previousEntries, nextEntries) {
  const left = previousEntries ?? [];
  const right = nextEntries ?? [];
  if (left.length !== right.length) return false;

  return left.every((entry, index) => {
    const nextEntry = right[index];
    return entry.id === nextEntry?.id && entry.firedAt === nextEntry?.firedAt;
  });
}

// INPUT: raw task record
// OUTPUT: normalized task structure
// EFFECT: Aligns backend notification checks with the same repeat and completion semantics used by the planner UI
function normalizeTask(task) {
  const beginDate = task.beginDate ?? task.date ?? normalizeLegacyPermanentBeginDate(task);
  const recurrence = normalizeRecurrence(task, beginDate);
  const type = recurrence.frequency === 'NONE' ? 'ONCE' : 'RECURRING';
  const endDate = type === 'ONCE' ? normalizeTaskEndDate(task, beginDate) : undefined;

  return {
    ...task,
    type,
    beginDate,
    endDate,
    date: type === 'ONCE' ? beginDate : undefined,
    recurrence,
    completedAt: type === 'ONCE' ? normalizeLegacyCompletedAt(task) : null,
  };
}

function repeatZone(task, user) {
  return task.type === 'RECURRING' && (task.timeMode ?? user.repeatTimes) === 'follow'
    ? task.timeZone ?? user.repeatTimeZone : null;
}

// INPUT: raw task list plus selected local date
// OUTPUT: active task occurrences for that day
// EFFECT: Resolves repeating and one-time task visibility before timed notification checks run
function tasksForDate(tasks, dateYmd, user = {}) {
  return occurrencesForDate((tasks ?? []).map(normalizeTask).filter(task => !repeatZone(task, user) && startMoment(task) === null), dateYmd);
}

function taskNotificationId(task, date) {
  const clock = task.type === 'ONCE' && task.timeZone && (task.timeMode === 'keep' ? 'keep' : task.timeZone);
  return `task:${task.id}:${date}:${task.startTime}${clock ? ':' + clock : ''}`;
}

function startMoment(task) {
  const date = task.date ?? task.beginDate;
  if (task.type !== 'ONCE' || task.date === null || !date || !task.timeZone || task.timeMode === 'keep' ||
      typeof task.startTime !== 'string' || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(task.startTime)) return null;
  const wall = Date.parse(`${date}T${task.startTime.padStart(5, '0')}:00Z`);
  const at = ms => {
    const p = getLocalDateParts(new Date(ms), task.timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  try {
    const day = 86400000;
    const offset = ms => at(ms) - ms;
    const first = wall - offset(wall - day);
    if (at(first) === wall) return first;
    const second = wall - offset(wall + day);
    return at(second) === wall ? second : first;
  } catch {
    return null;
  }
}

function prepareTasks(tasks, previousRunAt, now, user = {}) {
  previousRunAt = Math.max(previousRunAt, now - 86400000);
  const windows = new Map();
  const starts = new Map();
  const due = [];
  const twoDays = 2 * 86400000;
  const earliest = new Date(now.getTime() - twoDays).toISOString().slice(0, 10);
  const latest = new Date(now.getTime() + twoDays).toISOString().slice(0, 10);
  const byDay = (tasks ?? []).map(normalizeTask).filter(task => {
    if (task.type === 'ONCE' && ((task.completedAt && !isScheduleOnly(task)) || task.beginDate < earliest || task.beginDate > latest)) return false;
    const timeZone = repeatZone(task, user);
    if (!timeZone) return !check(task);
    if (!windows.has(timeZone)) {
      try {
        const first = getLocalDateParts(new Date(previousRunAt + 900000), timeZone).ymd;
        const last = getLocalDateParts(new Date(+now + 900000), timeZone).ymd;
        windows.set(timeZone, { first, last });
      } catch {
        windows.set(timeZone, null);
      }
    }
    const window = windows.get(timeZone);
    if (!window) return true;
    for (let date = window.first; date <= window.last; date = toYmd(Date.parse(date) + 86400000)) {
      const occurrence = getTaskOccurrence(task, date);
      if (occurrence?.startTime) check({ ...occurrence, type: 'ONCE', date, timeZone });
    }
    return false;
  });
  function check(task) {
    const key = JSON.stringify([task.date, task.startTime, task.timeZone, task.timeMode]);
    if (!starts.has(key)) starts.set(key, startMoment(task));
    const start = starts.get(key);
    if (start === null) return false;
    const reminder = start - 15 * 60000;
    if (reminder > previousRunAt && reminder <= now) due.push({ task, start });
    return true;
  }
  const dates = new Map();
  function getTasks(date) {
    if (!dates.has(date)) dates.set(date, occurrencesForDate(byDay, date));
    return dates.get(date);
  }
  return { due, getTasks };
}

function occurrencesForDate(tasks, dateYmd) {
  return tasks.flatMap(task => {
    const occurrence = getTaskOccurrence(task, dateYmd);
    return occurrence ? [occurrence] : [];
  });
}

// INPUT: one push-enabled subscription plus candidate tasks and scheduler timestamps
// OUTPUT: due notification payloads for that subscription
// EFFECT: Builds localized daily and task reminder pushes from the subscription's timezone and locale
function collectDueNotificationsForSubscription({
  subscription, tasks, previousRunAt, now, user, prepared = prepareTasks(tasks, previousRunAt, now, user),
}) {
  const previousParts = getLocalDateParts(previousRunAt, subscription.timezone || 'UTC');
  const currentParts = getLocalDateParts(now, subscription.timezone || 'UTC');
  const { due, getTasks } = prepared;
  const candidates = [];
  const checkedDates = [...new Set([previousParts.ymd, currentParts.ymd])];

  for (const hour of DAILY_NOTIFICATION_HOURS) {
    for (const dateYmd of checkedDates) {
      const notificationId = `daily:${dateYmd}:${hour}`;
      if (!crossedLocalMinute(previousParts, currentParts, dateYmd, hour * 60)) continue;
      candidates.push({
        id: notificationId,
        payload: buildDailyNotificationPayload(subscription.locale, dateYmd),
      });
    }
  }

  for (const dateYmd of checkedDates) {
    for (const task of getTasks(dateYmd)) {
      if (typeof task.startTime !== 'string' || !/^(?:[01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(task.startTime)) continue;
      if (task.type === 'ONCE' && task.beginDate !== dateYmd) continue;

      const [startHour, startMinute] = String(task.startTime)
        .split(':')
        .map((value) => Number(value));
      const taskReminderMinute = startHour * 60 + startMinute - 15;

      if (taskReminderMinute < 0) continue;
      if (!crossedLocalMinute(previousParts, currentParts, dateYmd, taskReminderMinute)) continue;

      candidates.push({
        id: taskNotificationId(task, dateYmd),
        payload: buildTaskNotificationPayload(subscription.locale, task.title, task.startTime),
      });
    }
  }

  for (const { task, start } of due) {
    const { hour, minute } = getLocalDateParts(new Date(start), subscription.timezone);
    const time = [hour, minute].map(value => String(value).padStart(2, '0')).join(':');
    candidates.push({
      id: taskNotificationId(task, task.date),
      payload: buildTaskNotificationPayload(subscription.locale, task.title, time),
    });
  }
  return candidates;
}

// INPUT: scheduler dependencies and timestamps
// OUTPUT: notification delivery summary
// EFFECT: Scans subscribed users, sends due pushes, prunes stale subscription history, and removes expired endpoints
async function dispatchDueNotifications({
  now = new Date(),
  previousRunAt = new Date(now.getTime() - DEFAULT_NOTIFICATION_INTERVAL_MS),
  userModel = User,
  taskModel = Task,
  sendNotification = sendWebPushNotification,
  pushTimeoutMs = 10_000,
  logger = console,
} = {}) {
  const userQuery = userModel.find(
    { 'pushSubscriptions.0': { $exists: true } },
    { pushSubscriptions: 1, repeatTimes: 1, repeatTimeZone: 1 }
  );
  const users =
    typeof userQuery.lean === 'function'
      ? await userQuery.lean()
      : await userQuery;

  let sentCount = 0;
  let removedSubscriptionCount = 0;

  async function processSubscription(subscription, prepared) {
    const history = pruneNotificationHistory(subscription.notificationHistory, now);
    const candidates = collectDueNotificationsForSubscription({ subscription, prepared, previousRunAt, now });
    for (const candidate of candidates) {
      if (hasNotificationHistoryEntry(history, candidate.id)) continue;
      const controller = new AbortController();
      let timer;
      try {
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => {
            const error = new Error('Push delivery timed out');
            controller.abort(error);
            reject(error);
          }, pushTimeoutMs);
        });
        await Promise.race([sendNotification(subscription, candidate.payload, { signal: controller.signal }), deadline]);
      } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) return null;
        logger.error('Notification delivery failed', error);
        if (controller.signal.aborted) break;
        continue;
      } finally {
        clearTimeout(timer);
      }
      history.push({ id: candidate.id, firedAt: now.toISOString() });
      sentCount += 1;
    }
    return areNotificationHistoriesEqual(subscription.notificationHistory, history)
      ? subscription
      : { ...subscription, notificationHistory: history };
  }

  async function processUser(user) {
    const taskQuery = taskModel.find({ userId: user._id, deletedAt: null }, { _id: 0, __v: 0, userId: 0 });
    const tasks = typeof taskQuery.lean === 'function' ? await taskQuery.lean() : await taskQuery;
    const prepared = prepareTasks(tasks, previousRunAt, now, user);
    const subscriptions = user.pushSubscriptions ?? [];
    await Promise.all(subscriptions.map(async subscription => {
      try {
        const next = await processSubscription(subscription, prepared);
        if (next === subscription) return;
        const { endpoint } = subscription;
        const result = await userModel.updateOne(
          { _id: user._id, 'pushSubscriptions.endpoint': endpoint },
          next
            ? { $set: { 'pushSubscriptions.$.notificationHistory': next.notificationHistory } }
            : { $pull: { pushSubscriptions: { endpoint } } },
          { runValidators: true }
        );
        if (!next && result?.modifiedCount !== 0) removedSubscriptionCount += 1;
      } catch (error) {
        logger.error('Notification subscription failed', error);
      }
    }));
  }

  await Promise.all(users.map(user => processUser(user).catch(error => {
    logger.error('User notification scan failed', error);
  })));

  return {
    sentCount,
    removedSubscriptionCount,
  };
}

// INPUT: optional scheduler dependencies
// OUTPUT: stop handle for the background interval
// EFFECT: Runs push notification scans immediately and then every minute while the backend stays online
function startNotificationScheduler({
  runDispatch = dispatchDueNotifications,
  logger = console,
  nowFn = () => new Date(),
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
  intervalMs = DEFAULT_NOTIFICATION_INTERVAL_MS,
} = {}) {
  let previousRunAt = new Date(nowFn().getTime() - intervalMs);

  async function runOnce() {
    try {
      const now = nowFn();
      const currentPreviousRunAt = previousRunAt;
      previousRunAt = now;
      await runDispatch({ now, previousRunAt: currentPreviousRunAt, logger });
    } catch (error) {
      logger.error('Notification scan failed', error);
    }
  }

  void runOnce();
  const timerId = setIntervalFn(() => {
    void runOnce();
  }, intervalMs);

  return {
    stop() {
      clearIntervalFn(timerId);
    },
  };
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

function normalizeTaskEndDate(task, beginDate) {
  if (!beginDate) return task.endDate;
  const candidate = task.endDate ?? task.beginDate ?? task.date ?? beginDate;
  return dayIndex(candidate) < dayIndex(beginDate) ? beginDate : candidate;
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
  if (task.recurrence?.frequency === 'NONE') {
    if (!isOneTimeTaskVisibleOnDate(task, dateYmd)) return null;
    return task.completedAt && !isScheduleOnly(task) ? null : task;
  }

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

function isOneTimeTaskVisibleOnDate(task, dateYmd) {
  const beginDate = task.beginDate;
  if (!beginDate) return false;
  const endDate = task.endDate ?? beginDate;
  return dayIndex(dateYmd) >= dayIndex(beginDate) && dayIndex(dateYmd) <= dayIndex(endDate);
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

function buildDailyNotificationPayload(locale, dateYmd) {
  return {
    title: locale === 'zh' ? '每日提醒' : 'Daily Reminder',
    body: locale === 'zh' ? '别忘了查看今天的任务。' : "Don't forget your tasks for today.",
    tag: `daily-${dateYmd}`,
    url: '/',
  };
}

function buildTaskNotificationPayload(locale, sourceTitle, startTime) {
  const source = typeof sourceTitle === 'string' ? sourceTitle.slice(0, 500) : '';
  const title = source.trim() ? stripNoteMarkup(source) : (locale === 'zh' ? '未命名任务' : 'Untitled task');
  const timeLabel = formatTimeLabel(startTime, locale);
  return {
    title:
      locale === 'zh'
        ? `任务即将开始：${title}`
        : `Task Starting Soon: ${title}`,
    body:
      locale === 'zh'
        ? `开始时间 ${timeLabel}`
        : `Starts at ${timeLabel}`,
    tag: `task-${title}-${startTime}`,
    url: '/',
  };
}

function formatTimeLabel(startTime, locale) {
  const [hour, minute] = String(startTime)
    .split(':')
    .map((value) => Number(value));
  const sampleDate = new Date(Date.UTC(2000, 0, 1, hour, minute));
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(sampleDate);
}

module.exports = {
  startMoment,
  DAILY_NOTIFICATION_HOURS,
  DEFAULT_NOTIFICATION_INTERVAL_MS,
  NOTIFICATION_HISTORY_RETENTION_MS,
  collectDueNotificationsForSubscription,
  crossedLocalMinute,
  dispatchDueNotifications,
  areNotificationHistoriesEqual,
  getLocalDateParts,
  pruneNotificationHistory,
  startNotificationScheduler,
  tasksForDate,
};
