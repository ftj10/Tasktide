// INPUT: push-enabled users, saved tasks, and scheduler timestamps
// OUTPUT: due-notification dispatch helpers and scheduler controls
// EFFECT: Sends daily and timed-task push notifications from the backend so alerts work on desktop browsers and supported mobile installs
const { stripNoteMarkup } = require('./noteMarkup');
const Task = require('./models/Task');
const User = require('./models/User');
const { collectDay, writeDay } = require('./dailyNotices');
const { sendWebPushNotification } = require('./pushNotifications');
const { dayIndex, getLocalDateParts, getTaskOccurrence, isScheduleOnly, normalizeTask, repeatZone, startMoment, toYmd } = require('./taskDates');

const NO_NOTIFICATION = -1;
const DEFAULT_NOTIFICATION_INTERVAL_MS = 60 * 1000;
const NOTIFICATION_HISTORY_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;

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

function validNotifyBefore(value) {
  return Number.isInteger(value) && value >= NO_NOTIFICATION && value <= 1440;
}

function validDailyTime(value) {
  return value === 'off' || (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

function readNotificationSettings(user) {
  return {
    notifyBefore: validNotifyBefore(user.notifyBefore) ? user.notifyBefore : 15,
    morningTime: validDailyTime(user.morningTime) ? user.morningTime : '08:00',
    eveningTime: validDailyTime(user.eveningTime) ? user.eveningTime : '17:00',
  };
}

// INPUT: saved tasks and their account
// OUTPUT: a lookup for the day of one time zone
// EFFECT: Reads the tasks for a daily message only when one is due, and once for all devices in that zone
function prepareDays(tasks, user = {}) {
  const days = new Map();
  return (date, zone) => {
    const key = `${date} ${zone}`;
    if (!days.has(key)) days.set(key, collectDay(tasks, date, zone, user));
    return days.get(key);
  };
}

function prepareTasks(tasks, previousRunAt, now, user = {}) {
  const day = 86400000;
  const from = Math.max(+previousRunAt, +now - day);
  const earliest = toYmd(from - day);
  const latest = toYmd(+now + 2 * day);
  const account = readNotificationSettings(user).notifyBefore;
  const groups = new Map();
  for (const raw of tasks ?? []) {
    try {
      if (!raw || raw.deletedAt) continue;
      const task = normalizeTask(raw);
      const once = task.type === 'ONCE';
      if (once && (!task.date || raw.date === null || task.date < earliest || task.date > latest ||
          (task.completedAt && !isScheduleOnly(task)))) continue;
      const zone = once ? task.timeMode !== 'keep' && task.timeZone : repeatZone(task, user);
      const key = zone || null;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(task);
    } catch {
      continue;
    }
  }

  const dates = new Map();
  function scan(tasks, zone, own) {
    const due = [];
    const first = getLocalDateParts(new Date(from), zone);
    const last = getLocalDateParts(new Date(+now + day), zone);
    const wall = parts => Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const earlyOffset = wall(getLocalDateParts(new Date(from - day), zone)) - Math.floor(from / 60000) * 60000 + day;
    const lateOffset = wall(last) - Math.floor(+now / 60000) * 60000 - day;
    const inWindow = ms => ms > from && ms <= now;
    for (let date = first.ymd; date <= last.ymd; date = toYmd(Date.parse(date) + day)) {
      let entries = !own && dates.get(date);
      if (!entries) {
        entries = [];
        for (const source of tasks) {
          try {
            const task = source.type === 'ONCE' ? source.date === date && source : getTaskOccurrence(source, date);
            if (!task || typeof task.startTime !== 'string' || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(task.startTime)) continue;
            const lead = task.notifyBefore ?? source.notifyBefore ?? account;
            if (lead === NO_NOTIFICATION || !validNotifyBefore(lead)) continue;
            const time = task.startTime;
            entries.push({ task, lead, minute: Number(time.slice(0, -3)) * 60 + Number(time.slice(-2)) });
          } catch {
            continue;
          }
        }
        if (!own) dates.set(date, entries);
      }
      const midnight = Date.parse(date);
      const starts = new Map();
      for (const { task, lead, minute } of entries) {
        const wallReminder = midnight + (minute - lead) * 60000;
        if (!inWindow(wallReminder - earlyOffset) && !inWindow(wallReminder - lateOffset)) continue;
        if (!starts.has(minute)) starts.set(minute, startMoment({ type: 'ONCE', date, timeZone: zone, startTime: task.startTime }));
        const start = starts.get(minute);
        const reminder = start - lead * 60000;
        if (start === null || start < +now - 2 * 60000 || !inWindow(reminder)) continue;
        const clock = own ? zone : task.type === 'ONCE' && task.timeZone && 'keep';
        const id = `task:${task.id}:${date}:${task.startTime}${clock ? ':' + clock : ''}:${lead}`;
        due.push({ task, start, id });
      }
    }
    return due;
  }
  const fixed = [];
  for (const [zone, group] of groups) {
    if (!zone) continue;
    try {
      fixed.push(...scan(group, zone, true));
    } catch {
      continue;
    }
  }
  const devices = new Map();
  return zone => {
    if (!groups.has(null)) return fixed;
    if (!devices.has(zone)) devices.set(zone, scan(groups.get(null), zone, false).concat(fixed));
    return devices.get(zone);
  };
}

// INPUT: one push-enabled subscription plus candidate tasks and scheduler timestamps
// OUTPUT: due notification payloads for that subscription
// EFFECT: Builds localized daily and task reminder pushes from the subscription's timezone and locale
function collectDueNotificationsForSubscription({
  subscription, tasks, previousRunAt, now, user = {}, prepared = prepareTasks(tasks, previousRunAt, now, user), days = prepareDays(tasks, user),
}) {
  const previousParts = getLocalDateParts(previousRunAt, subscription.timezone || 'UTC');
  const currentParts = getLocalDateParts(now, subscription.timezone || 'UTC');
  const due = prepared(subscription.timezone || 'UTC');
  const candidates = [];
  const checkedDates = [...new Set([previousParts.ymd, currentParts.ymd])];

  const { morningTime, eveningTime } = readNotificationSettings(user);
  for (const [kind, time] of [['morning', morningTime], ['evening', eveningTime]]) {
    if (time === 'off') continue;
    const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    for (const dateYmd of checkedDates) {
      const id = `daily:${dateYmd}:${kind}`;
      if (!crossedLocalMinute(previousParts, currentParts, dateYmd, minute) ||
          hasNotificationHistoryEntry(subscription.notificationHistory, id)) continue;
      const message = writeDay(days(dateYmd, subscription.timezone || 'UTC'), kind, subscription.locale);
      if (message) candidates.push({ id, payload: { ...message, tag: id, url: '/' } });
    }
  }

  for (const { task, start, id } of due) {
    const { hour, minute, ymd } = getLocalDateParts(new Date(start), subscription.timezone);
    const time = [hour, minute].map(value => String(value).padStart(2, '0')).join(':');
    candidates.push({
      id,
      payload: buildTaskNotificationPayload(subscription.locale, task.title, time, id, dayIndex(ymd) === dayIndex(currentParts.ymd) + 1),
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
    { pushSubscriptions: 1, notifyBefore: 1, morningTime: 1, eveningTime: 1, repeatTimes: 1, repeatTimeZone: 1 }
  );
  const users =
    typeof userQuery.lean === 'function'
      ? await userQuery.lean()
      : await userQuery;

  let sentCount = 0;
  let removedSubscriptionCount = 0;
  let turn = Promise.resolve();

  // INPUT: the work of preparing the messages of one device
  // OUTPUT: a promise for its result
  // EFFECT: Prepares one device at a time and lets the server answer in between, so a large account cannot block it
  function inTurn(work) {
    const result = turn.then(() => new Promise(resolve => setImmediate(resolve))).then(work);
    turn = result.catch(() => {});
    return result;
  }

  async function processSubscription(subscription, context) {
    const history = pruneNotificationHistory(subscription.notificationHistory, now);
    const candidates = await inTurn(() => collectDueNotificationsForSubscription({ subscription, previousRunAt, now, ...context }));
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
    const context = { user, prepared: prepareTasks(tasks, previousRunAt, now, user), days: prepareDays(tasks, user) };
    const subscriptions = user.pushSubscriptions ?? [];
    await Promise.all(subscriptions.map(async subscription => {
      try {
        const next = await processSubscription(subscription, context);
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

function buildTaskNotificationPayload(locale, sourceTitle, startTime, tag, tomorrow) {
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
        ? tomorrow ? `明天 ${timeLabel} 开始` : `开始时间 ${timeLabel}`
        : tomorrow ? `Starts tomorrow at ${timeLabel}` : `Starts at ${timeLabel}`,
    tag,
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
  readNotificationSettings,
  validDailyTime,
  validNotifyBefore,
  startMoment,
  DEFAULT_NOTIFICATION_INTERVAL_MS,
  NOTIFICATION_HISTORY_RETENTION_MS,
  collectDueNotificationsForSubscription,
  crossedLocalMinute,
  dispatchDueNotifications,
  areNotificationHistoriesEqual,
  getLocalDateParts,
  pruneNotificationHistory,
  startNotificationScheduler,
};
