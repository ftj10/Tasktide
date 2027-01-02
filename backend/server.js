// INPUT: HTTP requests for auth, tasks, reminders, and help questions
// OUTPUT: Express application plus startup helpers
// EFFECT: Exposes the backend API used by the weekly planner features and persists data through MongoDB models
require('dotenv').config({ path: require('node:path').join(__dirname, '.env') });
const { randomBytes, randomUUID } = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { promisify } = require('node:util');
const jwt = require('jsonwebtoken');

const Task = require('./models/Task');
const { showWarnings, confirmWarnings } = require('./oldTasks');
const User = require('./models/User');
const TrainingExample = require('./models/TrainingExample');
const AiKey = require('./models/AiKey');
const aiKeys = require('./aiKeys');
const claude = require('./claude');
const Reminder = require('./models/Reminder');
const HelpQuestion = require('./models/HelpQuestion');
const { getTaskRetentionCutoff, getExpiredTaskFilter, startTaskRetentionScheduler } = require('./taskRetention');
const { getPushPublicKey } = require('./pushNotifications');
const { readNotificationSettings, validDailyTime, validNotifyBefore, startNotificationScheduler } = require('./notificationScheduler');
const emailService = require('./emailService');

const app = express();
const SESSION_COOKIE_NAME = 'tasktide_session';
const SESSION_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SWITCH_TOKEN_EXPIRY = '30d';
const MIN_USERNAME_LENGTH = 3;
const MIN_PASSWORD_LENGTH = 8;

app.set('trust proxy', 1);

function getConfiguredOrigins() {
  return String(process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function getRequestOrigin(req) {
  const requestHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim();
  if (!requestHost) return null;

  const requestProtocol = String(req.headers['x-forwarded-proto'] ?? req.protocol ?? 'http')
    .split(',')[0]
    .trim();

  return `${requestProtocol}://${requestHost}`;
}

function getHeaderOrigin(value) {
  const headerValue = String(value ?? '').trim();
  if (!headerValue) return null;

  try {
    const parsedUrl = new URL(headerValue);
    return parsedUrl.origin;
  } catch {
    return null;
  }
}

function isTrustedRequestOrigin(req, origin) {
  if (!origin) return false;
  return origin === getRequestOrigin(req) || getConfiguredOrigins().includes(origin);
}

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(cors((req, callback) => callback(null, {
  origin: !req.headers.origin || isTrustedRequestOrigin(req, req.headers.origin),
  credentials: true,
})));
const defaultJson = express.json();
const trainingJson = express.json({ limit: '256kb' });
const batchJson = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  if (req.method === 'POST' && /^\/ai\/ask\/?$/i.test(req.path)) return next();
  let parser = defaultJson;
  if (req.method === 'POST' && /^\/training-examples\/?$/i.test(req.path)) parser = trainingJson;
  if (req.method === 'POST' && /^\/tasks\/batch\/?$/i.test(req.path)) parser = batchJson;
  return parser(req, res, error => error ? res.status(error.status || 400).end() : next());
});

function verifyCsrfOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }

  const cookieToken = readCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  const origin = getHeaderOrigin(req.headers.origin);
  const refererOrigin = getHeaderOrigin(req.headers.referer);
  const requestOrigin = origin || refererOrigin;

  if (requestOrigin && !isTrustedRequestOrigin(req, requestOrigin)) {
    return res.status(403).json({ error: "CSRF check failed" });
  }

  if (cookieToken && !requestOrigin) {
    return res.status(403).json({ error: "CSRF check failed" });
  }

  next();
}

app.use(verifyCsrfOrigin);

// Keep-Alive Endpoint for Render Free Tier
app.get('/ping', (req, res) => {
  console.log('Keep-alive ping received at:', new Date().toISOString());
  res.status(200).send('hi,afausbeweufhqweuofbajksbfweq');
});

function parseConfiguredAdminUsernames() {
  return new Set(
    String(process.env.ADMIN_USERNAMES ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
  );
}

function normalizeRole(role) {
  return role === 'ADMIN' || role === 'USER' ? role : null;
}

function normalizeAuthUsername(username) {
  return String(username ?? '').trim();
}

function normalizeStoredUsername(username) {
  return normalizeAuthUsername(username).toLowerCase();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildUsernameLookup(username) {
  const normalizedUsername = normalizeAuthUsername(username);
  return {
    username: new RegExp(`^${escapeRegExp(normalizedUsername)}$`, 'i'),
  };
}

function validateRegistrationPayload(username, password) {
  const normalizedUsername = normalizeStoredUsername(username);
  const normalizedPassword = String(password ?? '');

  if (normalizedUsername.length < MIN_USERNAME_LENGTH) {
    return { error: "Username must be at least 3 characters" };
  }

  if (normalizedPassword.length < MIN_PASSWORD_LENGTH) {
    return { error: "Password must be at least 8 characters" };
  }

  return {
    username: normalizedUsername,
    password: normalizedPassword,
  };
}

function validateLoginPayload(username, password) {
  const normalizedUsername = normalizeAuthUsername(username);
  const normalizedPassword = String(password ?? '');

  if (!normalizedUsername || !normalizedPassword) {
    return { error: "Username and password are required" };
  }

  return {
    username: normalizedUsername,
    password: normalizedPassword,
  };
}

function resolveUserRole(user) {
  if (parseConfiguredAdminUsernames().has(String(user?.username ?? '').trim().toLowerCase())) {
    return 'ADMIN';
  }
  const storedRole = normalizeRole(user?.role);
  if (storedRole) return storedRole;
  return 'USER';
}

function toSessionUser(user) {
  return {
    userId: String(user._id),
    sessionKey: user.sessionKey,
    username: user.username,
    role: resolveUserRole(user),
  };
}

function buildHelpQuestionFilter(user) {
  if (user.role === 'ADMIN') return {};

  const username = String(user.username ?? '').trim();
  if (!username) return null;

  const legacyOwnershipFilters = [
    { userId: { $exists: false }, username },
    { userId: null, username },
  ];

  if (mongoose.Types.ObjectId.isValid(user.userId)) {
    return {
      $or: [
        { userId: user.userId },
        ...legacyOwnershipFilters,
      ],
    };
  }

  return { $or: legacyOwnershipFilters };
}

async function persistResolvedUserRole(user) {
  const storedRole = normalizeRole(user?.role);
  if (storedRole) return storedRole;

  const resolvedRole = resolveUserRole(user);
  await User.updateOne(
    { _id: user._id },
    { $set: { role: resolvedRole } },
    { runValidators: true }
  );
  return resolvedRole;
}

async function accountStillCurrent(account) {
  const current = await User.findById(account.userId, 'sessionKey');
  return current && current.sessionKey === account.sessionKey;
}

async function upsertDbSavedAccount(owner, target, switchToken) {
  if (!await accountStillCurrent(target)) return false;
  const entry = { username: target.username, switchToken };
  const others = {
    $filter: {
      input: { $ifNull: ['$savedAccounts', []] },
      cond: { $ne: [{ $toLower: '$$this.username' }, { $literal: target.username.toLowerCase() }] },
    },
  };
  const result = await User.updateOne(
    { _id: owner.userId, sessionKey: owner.sessionKey ?? null },
    [{ $set: { savedAccounts: { $slice: [{ $concatArrays: [{ $literal: [entry] }, others] }, 10] } } }],
    { updatePipeline: true }
  );
  return Boolean(result.matchedCount);
}

function signSwitchToken(user) {
  return jwt.sign({ ...user, type: 'switch' }, process.env.JWT_SECRET, { expiresIn: SWITCH_TOKEN_EXPIRY });
}

function readCookieValue(cookieHeader, name) {
  const cookieText = String(cookieHeader ?? '');
  if (!cookieText) return null;

  const match = cookieText.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function isCrossHostnameRequest(req) {
  const origin = String(req.headers.origin ?? '').trim();
  const requestHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim();

  if (!origin || !requestHost) return false;

  try {
    return new URL(origin).hostname !== requestHost.split(':')[0];
  } catch {
    return false;
  }
}

function getSessionCookieSettings(req) {
  const configuredSameSite = String(process.env.SESSION_COOKIE_SAME_SITE ?? '').trim().toLowerCase();
  const sameSite =
    configuredSameSite === 'none'
      ? 'none'
      : configuredSameSite === 'strict'
      ? 'strict'
      : configuredSameSite === 'lax'
      ? 'lax'
      : isCrossHostnameRequest(req)
      ? 'none'
      : 'lax';
  const secure =
    String(process.env.SESSION_COOKIE_SECURE ?? '').trim().toLowerCase() === 'true' ||
    sameSite === 'none';

  return {
    httpOnly: true,
    sameSite,
    secure,
    maxAge: SESSION_COOKIE_MAX_AGE_MS,
    path: '/',
  };
}

function setSessionCookie(req, res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieSettings(req));
}

function clearSessionCookie(req, res) {
  const { sameSite, secure, path } = getSessionCookieSettings(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    sameSite,
    secure,
    path,
    httpOnly: true,
  });
}

// INPUT: raw push subscription payload
// OUTPUT: validated subscription row or null
// EFFECT: Normalizes browser subscription metadata before it is persisted for background push delivery
function normalizePushSubscription(payload) {
  const endpoint = String(payload?.endpoint ?? '').trim();
  const p256dh = String(payload?.keys?.p256dh ?? '').trim();
  const auth = String(payload?.keys?.auth ?? '').trim();
  const timezone = String(payload?.timezone ?? 'UTC').trim() || 'UTC';
  const locale = String(payload?.locale ?? 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  const userAgent = String(payload?.userAgent ?? '').trim();
  const expirationTime =
    payload?.expirationTime === null || payload?.expirationTime === undefined || payload?.expirationTime === ''
      ? null
      : Number(payload.expirationTime);

  if (!endpoint || !p256dh || !auth) {
    return null;
  }

  return {
    endpoint,
    expirationTime: Number.isFinite(expirationTime) ? expirationTime : null,
    keys: {
      p256dh,
      auth,
    },
    timezone,
    locale,
    userAgent,
  };
}

// INPUT: userId
// OUTPUT: cleanup completion
// EFFECT: Removes the signed-in user's tasks that are no longer kept, with the same rule as the background cleanup
function cleanupTasksForUser(userId) {
  return Task.deleteMany({ userId, ...getExpiredTaskFilter() });
}

// INPUT: raw task request payload plus authenticated user id
// OUTPUT: normalized task persistence payload
// EFFECT: Keeps task completion state anchored to completedAt instead of the legacy done flag
function normalizeTaskWritePayload(taskPayload, userId) {
  return buildTaskUpdate(taskPayload, userId).$set;
}

function canonicalTimeZone(value) {
  if (typeof value !== 'string' || /^[+-]/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

const TASK_HORIZONS = ['NEXT', 'HORIZON', 'DIRECTION'];
const TASK_DATE_FIELDS = ['date', 'endDate', 'beginDate', 'deadline'];

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// INPUT: raw task payloads, and whether fields may be left out
// OUTPUT: message for the first invalid task, or null
// EFFECT: Lets the write routes refuse invalid tasks before anything is saved
function findTaskError(tasks, { partial = false, id, isStored = () => false } = {}) {
  const hasText = value => typeof value === 'string' && value.trim().length > 0;
  for (const task of tasks) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) return 'Invalid task';
    if (Object.keys(task).some(key => key.startsWith('$') || key.includes('.'))) return 'Invalid task';
    if ((!partial || Object.hasOwn(task, 'title')) && !hasText(task.title)) return 'Invalid title';
    if (!partial && !hasText(task.id)) return 'Invalid id';
    if (task.trackCompletion != null && typeof task.trackCompletion !== 'boolean') return 'Invalid trackCompletion';
    if (task.deadlineNotice != null && ![-1, 1, 3, 7].includes(task.deadlineNotice)) return 'Invalid deadlineNotice';
    if (task.notifyBefore != null && !validNotifyBefore(task.notifyBefore)) return 'Invalid notifyBefore';
    if (task.timeZone != null && (typeof task.timeZone !== 'string' || task.timeZone.length > 64)) return 'Invalid time zone';
    if (task.timeMode != null && !['follow', 'keep'].includes(task.timeMode)) return 'Invalid timeMode';
    if (task.horizon != null && !TASK_HORIZONS.includes(task.horizon)) return 'Invalid horizon';
    const recurring = task.type === 'RECURRING' || task.type === 'PERMANENT';
    if (!recurring) {
      if (task.parentId != null && (!hasText(task.parentId) || task.parentId === (id ?? task.id))) return 'Invalid parentId';
      const undated = task.date === null || task.date === '';
      if (task.deadline && !undated && ((task.date ?? task.beginDate) > task.deadline || task.endDate > task.deadline) && !isStored(task)) return 'Invalid deadline';
    }
    const badDate = TASK_DATE_FIELDS.find(field => !(recurring && field === 'deadline') && task[field] != null && task[field] !== '' && !isCalendarDate(task[field]));
    if (badDate) return `Invalid ${badDate}`;
    if (task.type === 'RECURRING' && !(task.beginDate || task.date)) return 'Recurring tasks need a start date';
    const { weekday } = task;
    if (weekday != null && (!Number.isInteger(weekday) || weekday < 1 || weekday > 7)) return 'Invalid weekday';
    const overrides = Object.values(task.occurrenceOverrides ?? {});
    if (overrides.length > 1000) return 'Too many changed days';
    for (const override of overrides) {
      if (!override || typeof override !== 'object' || Array.isArray(override)) return 'Invalid task';
      if (override.notifyBefore != null && !validNotifyBefore(override.notifyBefore)) return 'Invalid notifyBefore';
      if (override.title != null && typeof override.title !== 'string') return 'Invalid title';
    }
  }
  return null;
}

// INPUT: raw task payloads, the signed-in user id, and the findTaskError options
// OUTPUT: message for the first invalid task, or null
// EFFECT: Accepts a tick or note on a task whose saved days already lie after its deadline
async function findTaskWriteError(tasks, userId, options = {}) {
  const error = findTaskError(tasks, options);
  if (error !== 'Invalid deadline') return error;
  const days = task => {
    const start = task.date ?? task.beginDate;
    return [start, task.endDate || start, task.deadline].join();
  };
  const ids = options.id ? [options.id] : tasks.map(task => task?.id).filter(value => typeof value === 'string');
  const saved = await Task.find({ userId, id: { $in: ids } });
  const known = new Map(saved.map(task => [task.id, days(task)]));
  return findTaskError(tasks, { ...options, isStored: task => known.get(options.id ?? task.id) === days(task) });
}

function buildTaskUpdate(taskPayload, userId, previous) {
  const { done, deletedAt, deletionId, restoredAt, restoredBy, automatic, cleanup, cleanupAfter, cleanupDisabled, cleanupToken, ...nextTaskPayload } = taskPayload ?? {};
  for (const field of TASK_DATE_FIELDS) {
    if (nextTaskPayload[field] === '') nextTaskPayload[field] = null;
  }
  if (Object.hasOwn(nextTaskPayload, 'timeZone')) nextTaskPayload.timeZone = canonicalTimeZone(nextTaskPayload.timeZone);
  const startTime = 'startTime' in nextTaskPayload ? nextTaskPayload.startTime : previous?.startTime;
  if (!startTime && ('startTime' in nextTaskPayload || 'notifyBefore' in nextTaskPayload)) nextTaskPayload.notifyBefore = null;
  for (const override of Object.values(nextTaskPayload.occurrenceOverrides ?? {})) {
    if (!(override.startTime ?? startTime)) delete override.notifyBefore;
  }
  const taskType = nextTaskPayload?.type;
  const isRecurringTask =
    taskType === 'RECURRING' || taskType === 'PERMANENT'
      ? true
      : taskType === 'ONCE'
      ? false
      : nextTaskPayload?.recurrence?.frequency
      ? nextTaskPayload.recurrence.frequency !== 'NONE'
      : false;
  const nextCompletedAt = isRecurringTask
    ? null
    : nextTaskPayload.completedAt === ''
    ? null
    : nextTaskPayload.completedAt ?? (done ? nextTaskPayload.updatedAt ?? nextTaskPayload.createdAt ?? new Date().toISOString() : null);
  const unset = { done: 1, cleanup: 1 };
  const deadline = 'deadline' in nextTaskPayload ? nextTaskPayload.deadline : previous?.deadline;
  if (isRecurringTask || (('deadline' in nextTaskPayload || 'deadlineNotice' in nextTaskPayload) &&
      (!deadline || (!taskType && ['RECURRING', 'PERMANENT'].includes(previous?.type))))) unset.deadlineNotice = 1;
  else if (nextTaskPayload.deadlineNotice === 1) nextTaskPayload.deadlineNotice = null;
  if (taskType === 'ONCE') {
    Object.assign(unset, { beginDate: 1, weekday: 1, recurrence: 1, occurrenceOverrides: 1 });
    const start = nextTaskPayload.date === null ? null : nextTaskPayload.date ?? nextTaskPayload.beginDate;
    if (!start || !(nextTaskPayload.endDate > start)) unset.endDate = 1;
  } else if (taskType === 'RECURRING' || taskType === 'PERMANENT') {
    Object.assign(unset, { date: 1, weekday: 1, parentId: 1, deadline: 1 });
    if (taskType === 'RECURRING') {
      unset.endDate = 1;
      nextTaskPayload.beginDate ??= nextTaskPayload.date;
    }
  }
  for (const field of Object.keys(unset)) delete nextTaskPayload[field];
  const editTime = Date.parse(nextTaskPayload.updatedAt);
  if (!(editTime <= Date.now())) delete nextTaskPayload.updatedAt;

  return {
    $set: { ...nextTaskPayload, userId, completedAt: nextCompletedAt },
    $unset: unset,
  };
}

function activeTaskFilter(own, update) {
  const edit = update.$set.updatedAt;
  return { ...own, deletedAt: null, ...(edit && { $or: [{ updatedAt: null }, { updatedAt: { $lte: new Date(edit) } }] }) };
}

// INPUT: task update
// OUTPUT: extra Mongoose write options
// EFFECT: Stores the time the user made the edit, so devices can tell which edit is the latest
function keepEditTime(update) {
  return update.$set.updatedAt ? { timestamps: { updatedAt: false } } : {};
}

// INPUT: deletion ids as comma-separated text
// OUTPUT: list of well-formed deletion ids
// EFFECT: Ignores anything that TaskTide could not have made itself
function readDeletionIds(value) {
  return typeof value === 'string' ? value.split(',').filter(id => /^[A-Za-z0-9-]{1,64}$/.test(id)) : [];
}

// INPUT: raw task payload, user id, deletions to undo and optional list of batch inserts
// OUTPUT: "created", "saved", or "ignored"
// EFFECT: Saves a task; a deleted one comes back as the new version only when it is named or newer than its deletion
async function saveNewTask(task, userId, undoneDeletions = [], inserts) {
  const update = buildTaskUpdate(task, userId);
  const own = { id: update.$set.id, userId };
  const active = activeTaskFilter(own, update);
  const editTime = new Date(update.$set.updatedAt ?? Date.now());
  if (inserts) update.$set.updatedAt ??= editTime;
  const options = { runValidators: true, ...keepEditTime(update) };
  const kept = new Set(['_id', '__v', 'type', 'createdAt', 'updatedAt', 'restoredAt', 'restoredBy', ...Object.keys(update.$set)]);
  const leftOvers = Object.keys(Task.schema.paths).map(path => path.split('.')[0]).filter(field => !kept.has(field));
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await Task.updateOne(active, update, { upsert: true, setDefaultsOnInsert: true, ...options });
      if (result.upsertedCount > 0) {
        inserts?.push({ id: own.id, updatedAt: editTime });
        return 'created';
      }
      return 'saved';
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    const unset = { ...update.$unset, ...Object.fromEntries(leftOvers.map(field => [field, 1])) };
    const automatic = await Task.updateOne(
      { ...own, automatic: true, deletedAt: { $ne: null }, updatedAt: { $lte: editTime } },
      { $set: { ...update.$set, restoredAt: new Date() }, $unset: unset }, options
    );
    if (automatic.matchedCount) return 'saved';
    const revived = await Task.updateOne(
      { ...own, automatic: { $ne: true }, $or: [{ deletedAt: { $lt: editTime } }, { deletedAt: { $ne: null }, deletionId: { $in: undoneDeletions } }] },
      { $set: update.$set, $unset: unset }, options
    );
    if (revived.matchedCount) return 'saved';
  }
  return 'ignored';
}

// INPUT: userId
// OUTPUT: cleanup completion
// EFFECT: Removes completed reminders older than 30 days for the signed-in user
function cleanupRemindersForUser(userId) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 30);

  return Reminder.deleteMany({
    userId,
    done: true,
    updatedAt: { $lt: cutoffDate.toISOString() }
  });
}

async function checkToken(token, switchUsername) {
  let payload;
  try {
    payload = await promisify(jwt.verify)(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
  if (payload.type !== (switchUsername ? 'switch' : undefined)) return null;
  if (switchUsername && payload.username?.toLowerCase() !== switchUsername.toLowerCase()) return null;
  const user = await User.findById(payload.userId, '_id username role sessionKey');
  if (!user || user.sessionKey !== payload.sessionKey) return null;
  if (switchUsername && user.username.toLowerCase() !== switchUsername.toLowerCase()) return null;
  return toSessionUser(user);
}

// INPUT: session cookie or bearer token request header
// OUTPUT: decoded user on req.user or an auth error response
// EFFECT: Protects planner routes so each request is tied to a signed-in user
async function authenticateToken(req, res, next, optional = false) {
  const token = readCookieValue(req.headers.cookie, SESSION_COOKIE_NAME) || req.headers.authorization?.split(' ')[1];
  if (!token) return optional ? next() : res.status(401).json({ error: "Access denied" });
  try {
    req.user = await checkToken(token);
  } catch {
    return res.status(503).json({ error: 'Unable to check session' });
  }
  if (!req.user) return res.status(403).json({ error: "Invalid token" });
  next();
}

const optionalAuthenticateToken = (req, res, next) => authenticateToken(req, res, next, true);

// INPUT: username and password
// OUTPUT: registration success or validation failure
// EFFECT: Creates a new account for the planner authentication feature
app.post('/register', async (req, res) => {
  try {
    const validatedPayload = validateRegistrationPayload(req.body?.username, req.body?.password);
    if (validatedPayload.error) {
      return res.status(400).json({ error: validatedPayload.error });
    }
    
    const existingUser = await User.findOne(buildUsernameLookup(validatedPayload.username));
    if (existingUser) return res.status(400).json({ error: "Username taken" });

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(validatedPayload.password, salt);
    
    const newUser = new User({
      username: validatedPayload.username,
      password: hashedPassword,
      sessionKey: randomUUID(),
      role: resolveUserRole({ username: validatedPayload.username }),
    });
    await newUser.save();

    res.status(201).json({ message: "Registered" });
  } catch (err) {
    res.status(500).json({ error: "Failed to register" });
  }
});

// INPUT: username and password
// OUTPUT: session profile for the frontend session
// EFFECT: Starts an authenticated planner session for an existing user
app.post('/login', async (req, res) => {
  try {
    const validatedPayload = validateLoginPayload(req.body?.username, req.body?.password);
    if (validatedPayload.error) {
      return res.status(400).json({ error: validatedPayload.error });
    }

    const user = await User.findOne(buildUsernameLookup(validatedPayload.username));
    if (!user) return res.status(400).json({ error: "Invalid credentials" });

    const validPassword = await bcrypt.compare(validatedPayload.password, user.password);
    if (!validPassword) return res.status(400).json({ error: "Invalid credentials" });

    await persistResolvedUserRole(user);
    const sessionUser = toSessionUser(user);
    const token = jwt.sign(sessionUser, process.env.JWT_SECRET, { expiresIn: '7d' });
    const switchToken = signSwitchToken(sessionUser);

    setSessionCookie(req, res, token);
    res.status(200).json({ username: user.username, role: sessionUser.role, switchToken });
  } catch (err) {
    res.status(500).json({ error: "Failed to log in" });
  }
});

// INPUT: username plus a previously-issued switch token
// OUTPUT: new session cookie for the target account
// EFFECT: Switches the active browser session without requiring a password
app.post("/account-switch", async (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const switchToken = String(req.body?.switchToken ?? '').trim();

  if (!username || !switchToken) {
    return res.status(400).json({ error: "Username and switchToken are required" });
  }

  try {
    const sessionUser = await checkToken(switchToken, username);
    if (!sessionUser) return res.status(401).json({ error: "Switch token invalid or expired" });
    const token = jwt.sign(sessionUser, process.env.JWT_SECRET, { expiresIn: '7d' });

    setSessionCookie(req, res, token);
    res.status(200).json({ username: sessionUser.username, role: sessionUser.role });
  } catch {
    res.status(503).json({ error: "Failed to switch account" });
  }
});

// INPUT: current session plus secondary username and password
// OUTPUT: switch tokens for saved-account connections
// EFFECT: Authenticates a secondary account and syncs saved-account links across connected accounts
app.post("/account-token", optionalAuthenticateToken, async (req, res) => {
  try {
    const validatedPayload = validateLoginPayload(req.body?.username, req.body?.password);
    if (validatedPayload.error) {
      return res.status(400).json({ error: validatedPayload.error });
    }

    const user = await User.findOne(buildUsernameLookup(validatedPayload.username));
    if (!user) return res.status(400).json({ error: "Invalid credentials" });

    const validPassword = await bcrypt.compare(validatedPayload.password, user.password);
    if (!validPassword) return res.status(400).json({ error: "Invalid credentials" });

    await persistResolvedUserRole(user);
    const target = toSessionUser(user);
    const switchToken = signSwitchToken(target);
    const newConnections = [];
    const owner = req.user;
    if (owner) {
      const ownerToken = signSwitchToken(owner);
      for (const entry of user.savedAccounts || []) {
        if (!entry.username || [owner.username, target.username].some(name => name.toLowerCase() === entry.username.toLowerCase())) continue;
        const connection = await checkToken(entry.switchToken, entry.username);
        if (!connection) continue;
        const freshToken = signSwitchToken(connection);
        if (await upsertDbSavedAccount(owner, connection, freshToken) &&
            await upsertDbSavedAccount(connection, owner, ownerToken)) {
          newConnections.push({ username: connection.username, switchToken: freshToken });
        }
      }
      if (!await upsertDbSavedAccount(owner, target, switchToken) ||
          !await upsertDbSavedAccount(target, owner, ownerToken) ||
          !await accountStillCurrent(owner)) {
        return res.status(409).json({ error: 'Account changed' });
      }
    }

    res.status(200).json({ username: user.username, switchToken, newConnections });
  } catch {
    res.status(503).json({ error: "Failed to generate account token" });
  }
});

// INPUT: authenticated session
// OUTPUT: saved account connections for the current user
// EFFECT: Restores server-synced account switch targets into the signed-in browser
app.get('/account-connections', authenticateToken, async (req, res) => {
  try {
    const user = await User.findOne(buildUsernameLookup(req.user.username));
    res.status(200).json({ connections: user?.savedAccounts ?? [] });
  } catch {
    res.status(500).json({ error: 'Failed to fetch connections' });
  }
});

// INPUT: authenticated session cookie
// OUTPUT: signed-in session profile
// EFFECT: Lets the frontend restore the current browser session without reading the JWT in JavaScript
app.get('/session', authenticateToken, async (req, res) => {
  res.status(200).json({
    username: req.user.username,
    role: req.user.role,
  });
});

const aiKeyWrites = new Map();
const aiRunning = new Set();
const keyChecks = new Map();

function takeAiPlace(userId) {
  if (aiRunning.has(userId)) return 'running';
  if (aiRunning.size >= 20) return 'busy';
  aiRunning.add(userId);
}

function countKeyCheck(userId, ip) {
  const now = Date.now();
  const cutoff = now - 3600000;
  for (const [id, times] of keyChecks) {
    while (times[0] <= cutoff) times.shift();
    if (!times.length) keyChecks.delete(id);
  }
  const ids = ['user:' + userId, 'ip:' + ip];
  if (ids.some(id => keyChecks.get(id)?.length >= 10)) return false;
  for (const id of ids) {
    const times = keyChecks.get(id) ?? [];
    times.push(now);
    keyChecks.set(id, times);
  }
  return true;
}

function keyInfo({ company, revision, last4, savedAt }, usable) {
  return { company, revision, last4, savedAt, usable };
}

function checkAiAccount(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  const changed = () => res.status(409).json({ reason: 'changed' });
  let account;
  try {
    account = decodeURIComponent(req.get('x-tasktide-account') || '');
  } catch {
    return changed();
  }
  if (!account || account.toLowerCase() !== req.user.username.toLowerCase()) return changed();
  if (!aiKeys.available) {
    return req.method === 'GET' ? res.json({ available: false }) : res.status(404).json({ reason: 'unavailable' });
  }
  next();
}

async function aiKeyRoute(req, res) {
  const changed = () => res.status(409).json({ reason: 'changed' });
  const { userId } = req.user;

  async function run() {
    const entry = await AiKey.findOne({ userId });
    if (req.method === 'GET') {
      return res.json({ available: true, key: entry ? keyInfo(entry, !!aiKeys.open(entry)) : null });
    }
    const revision = req.body?.revision;
    if (revision !== (entry?.revision ?? null)) return changed();
    if (req.method === 'DELETE') {
      if (entry && !(await AiKey.deleteOne({ userId, revision })).deletedCount) return changed();
      return res.json({ key: null });
    }
    const testing = req.method === 'POST';
    let key;
    if (testing) {
      key = entry && aiKeys.open(entry);
      if (!key) return res.status(422).json({ reason: 'enter_again' });
    } else {
      key = typeof req.body.key === 'string' ? req.body.key.trim() : '';
      if (key.startsWith('sk-ant-admin')) return res.status(422).json({ reason: 'admin' });
      if (!/^sk-ant-[!-~]{13,293}$/.test(key)) return res.status(422).json({ reason: 'format' });
    }
    if (res.destroyed) return;
    if (!countKeyCheck(userId, req.ip)) return res.status(429).json({ reason: 'often' });
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const reason = await claude.check(key, controller.signal) ?? null;
    if (testing) return res.json({ reason });
    if (reason && reason !== 'no_credit') return res.status(422).json({ reason });
    if (!await accountStillCurrent(req.user)) return changed();
    const next = aiKeys.seal(userId, key);
    const result = await AiKey.updateOne({ userId, revision }, { $set: next }, { upsert: !entry });
    if (!result.matchedCount && !result.upsertedCount) return changed();
    return res.json({ key: keyInfo(next, true), reason });
  }

  const checking = req.method === 'PUT' || req.method === 'POST';
  if (checking) {
    const reason = takeAiPlace(userId);
    if (reason) return res.status(429).json({ reason });
  }
  try {
    if (req.method === 'PUT' || req.method === 'DELETE') return await withWrite(aiKeyWrites, userId, run);
    return await run();
  } catch (error) {
    if (error?.code === 11000) return changed();
    return res.status(503).end();
  } finally {
    if (checking) aiRunning.delete(userId);
  }
}

app.get('/user/ai-key', authenticateToken, checkAiAccount, aiKeyRoute);
app.put('/user/ai-key', authenticateToken, checkAiAccount, aiKeyRoute);
app.delete('/user/ai-key', authenticateToken, checkAiAccount, aiKeyRoute);
app.post('/user/ai-key/test', authenticateToken, checkAiAccount, aiKeyRoute);

const askJson = express.json({ limit: '2mb' });
const asks = new Map();

function countAsk(userId) {
  const now = Date.now();
  for (const [id, times] of asks) {
    while (times[0] <= now - 86400000) times.shift();
    if (!times.length) asks.delete(id);
  }
  const times = asks.get(userId) ?? [];
  if (times.length >= 100 || times.at(-40) > now - 3600000) return false;
  times.push(now);
  asks.set(userId, times);
  return true;
}

app.post('/ai/ask', authenticateToken, checkAiAccount, async (req, res) => {
  const { userId } = req.user;
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const error = await new Promise(resolve => askJson(req, res, resolve));
  const { prompt, messages, revision } = req.body ?? {};
  if (error?.status === 413 || (typeof prompt === 'string' && prompt.length > 400000)) {
    return res.status(422).json({ reason: 'too_long' });
  }
  if (error) return res.status(400).end();
  if (messages !== undefined) {
    if (prompt !== undefined || !Array.isArray(messages) || messages.length > 60 || messages.length % 2 !== 1 ||
        messages.some((item, i) => item?.role !== (i % 2 ? 'assistant' : 'user') ||
          typeof item.content !== 'string' || !item.content.trim() || Object.keys(item).length !== 2)) {
      return res.status(400).end();
    }
    if (messages.reduce((total, item) => total + item.content.length, 0) > 400000) {
      return res.status(422).json({ reason: 'too_long' });
    }
  } else if (typeof prompt !== 'string' || !prompt.trim()) return res.status(400).end();
  const reason = takeAiPlace(userId);
  if (reason) return res.status(429).json({ reason });
  try {
    const entry = await AiKey.findOne({ userId });
    if (!entry || entry.revision !== revision) return res.status(409).json({ reason: 'changed' });
    const key = aiKeys.open(entry);
    if (!key) return res.status(422).json({ reason: 'enter_again' });
    if (!await accountStillCurrent(req.user)) return res.status(409).json({ reason: 'changed' });
    if (res.destroyed || controller.signal.aborted) return;
    if (!countAsk(userId)) return res.status(429).json({ reason: 'often' });
    const result = await claude.ask(key, messages ?? prompt, { maxTokens: 32000, timeout: 120000, signal: controller.signal });
    return res.status(result.reason ? 422 : 200).json(result);
  } catch {
    return res.status(503).end();
  } finally {
    aiRunning.delete(userId);
  }
});

const trainingWrites = new Map();

const subscriptionWrites = new Map();

const batchWrites = new Map();

async function withWrite(writes, key, write) {
  const pending = (writes.get(key) ?? Promise.resolve()).then(write, write);
  writes.set(key, pending);
  try {
    return await pending;
  } finally {
    if (writes.get(key) === pending) writes.delete(key);
  }
}

app.delete('/training-examples', authenticateToken, async (req, res) => {
  const userId = req.user.userId;
  await withWrite(trainingWrites, userId, async () => {
    try {
      await TrainingExample.deleteMany({ userId });
      res.json({ deleted: true });
    } catch {
      res.sendStatus(500);
    }
  });
});

const trainingSources = new Set(['chatgpt', 'claude', 'gemini', 'copilot', 'deepseek', 'other']);

app.post('/training-examples', authenticateToken, async (req, res) => {
  const fields = [req.body];
  while (fields.length) {
    const value = fields.pop();
    if (typeof value === 'string' && /sk-(ant|proj)-/i.test(value)) return res.json({ stored: false });
    if (value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) fields.push(name, child);
    }
  }
  const { words, taskList, answer, changes, language, source } = req.body ?? {};
  if (typeof words !== 'string' || !words.trim() || typeof taskList !== 'string' ||
      typeof answer !== 'string' || !answer.trim() || !['en', 'zh'].includes(language) ||
      !Array.isArray(changes) || changes.length < 1 || changes.length > 100 ||
      changes.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
    return res.sendStatus(400);
  }
  const userId = req.user.userId;
  await withWrite(trainingWrites, userId, async () => {
    try {
      const createdAt = new Date();
      const count = await TrainingExample.countDocuments({ userId, createdAt: { $gt: new Date(createdAt.getTime() - 86400000) } });
      const user = await User.findOne({ _id: userId });
      if (!user) return res.sendStatus(404);
      if (user.shareTraining === false) return res.json({ stored: false });
      if (count >= 50) return res.sendStatus(429);
      await TrainingExample.create({
        userId, words, taskList, answer, changes: JSON.stringify(changes), language,
        source: trainingSources.has(source) ? source : null, createdAt,
      });
      res.status(201).json({ stored: true });
    } catch {
      res.sendStatus(500);
    }
  });
});

function sendTimeZone(res, user) {
  if (!user) return res.sendStatus(404);
  res.json({ repeatTimes: user.repeatTimes ?? 'keep', repeatTimeZone: user.repeatTimeZone ?? null });
}

app.get('/user/time-zone', authenticateToken, async (req, res) => {
  try {
    sendTimeZone(res, await User.findOne({ _id: req.user.userId }, 'repeatTimes repeatTimeZone'));
  } catch {
    res.sendStatus(500);
  }
});

app.put('/user/time-zone', authenticateToken, async (req, res) => {
  const repeatTimes = req.body?.repeatTimes;
  const zone = canonicalTimeZone(req.body?.timeZone);
  if (!zone || !['keep', 'follow'].includes(repeatTimes)) return res.sendStatus(400);
  const fields = { repeatTimes };
  if (repeatTimes === 'follow') fields.repeatTimeZone = { $ifNull: ['$repeatTimeZone', zone] };
  try {
    sendTimeZone(res, await User.findOneAndUpdate({ _id: req.user.userId }, [{ $set: fields }],
      { updatePipeline: true, returnDocument: 'after', projection: { repeatTimes: 1, repeatTimeZone: 1 } }));
  } catch {
    res.sendStatus(500);
  }
});

app.get('/user/notifications', authenticateToken, async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.user.userId }, 'notifyBefore morningTime eveningTime');
    if (!user) return res.sendStatus(404);
    res.json(readNotificationSettings(user));
  } catch {
    res.sendStatus(500);
  }
});

app.put('/user/notifications', authenticateToken, async (req, res) => {
  const checks = { notifyBefore: validNotifyBefore, morningTime: validDailyTime, eveningTime: validDailyTime };
  const fields = Object.fromEntries(Object.entries(req.body ?? {}).filter(([name]) => Object.hasOwn(checks, name)));
  const names = Object.keys(fields);
  if (!names.length || names.some(name => !checks[name](fields[name]))) return res.sendStatus(400);
  try {
    const user = await User.findOneAndUpdate({ _id: req.user.userId }, { $set: fields },
      { returnDocument: 'after', projection: { notifyBefore: 1, morningTime: 1, eveningTime: 1 } });
    if (!user) return res.sendStatus(404);
    res.json(readNotificationSettings(user));
  } catch {
    res.sendStatus(500);
  }
});

app.put('/user/cleanup', authenticateToken, restoreHandler(async (req, res) => {
  const { enabled } = req.body ?? {};
  if (typeof enabled !== 'boolean') return res.sendStatus(400);
  const userId = req.user.userId;
  const result = await User.updateOne({ _id: userId }, { $set: { cleanupEnabled: enabled, cleanupRevision: randomUUID() } });
  if (!result.matchedCount) return res.sendStatus(404);
  await Task.updateMany({ userId, cleanup: { $exists: true } }, { $unset: { cleanup: 1 } }, { timestamps: false });
  res.json({ enabled });
}));

app.post('/tasks/recover-copy', authenticateToken, restoreHandler(async (req, res) => {
  const error = findTaskError([req.body], { isStored: () => true });
  if (error) return res.status(400).json({ error });
  const userId = req.user.userId;
  const { $set } = buildTaskUpdate(req.body, userId);
  const now = new Date();
  const copy = { ...$set, createdAt: now, updatedAt: now, restoredAt: now };
  await Task.updateOne({ userId, id: copy.id }, { $setOnInsert: copy },
    { upsert: true, runValidators: true, timestamps: false });
  res.json({ id: copy.id });
}));

app.post('/tasks/cleanup-received', authenticateToken, restoreHandler(async (req, res) => {
  await confirmWarnings(req.user.userId, req.body?.token);
  res.sendStatus(204);
}));

app.put('/user/training', authenticateToken, async (req, res) => {
  const shareTraining = req.body?.shareTraining;
  if (typeof shareTraining !== 'boolean') return res.sendStatus(400);
  try {
    const result = await User.updateOne({ _id: req.user.userId }, { $set: { shareTraining } });
    if (!result.matchedCount) return res.sendStatus(404);
    res.json({ shareTraining });
  } catch {
    res.sendStatus(500);
  }
});

// INPUT: authenticated session
// OUTPUT: current account profile
// EFFECT: Gives settings pages the latest account preferences and role
app.get('/user/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.user.userId });
    if (!user) return res.status(404).json({ error: "User not found" });

    res.status(200).json({
      username: user.username,
      role: resolveUserRole(user),
      email: user.email ?? null,
      emailNotifications: Boolean(user.emailNotifications),
      shareTraining: user.shareTraining !== false,
      cleanupEnabled: user.cleanupEnabled !== false,
      avatar: user.avatar ?? null,
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to load user" });
  }
});

async function replacePassword(user, newPassword, reset, endpoint) {
  const sessionKey = randomUUID();
  const password = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
  const filter = { _id: user._id, password: user.password, sessionKey: user.sessionKey ?? null };
  if (reset) filter.passwordResetToken = user.passwordResetToken;
  const update = { $set: { password, sessionKey, savedAccounts: [], passwordResetToken: null, passwordResetExpiry: null } };
  if (typeof endpoint === 'string' && endpoint) update.$pull = { pushSubscriptions: { endpoint: { $ne: endpoint } } };
  else update.$set.pushSubscriptions = [];
  const result = await User.updateOne(filter, update);
  if (!result.matchedCount) return null;
  try {
    await User.updateMany({ _id: { $ne: user._id } }, {
      $pull: { savedAccounts: buildUsernameLookup(user.username) },
    });
  } catch {}
  return sessionKey;
}

// INPUT: authenticated current and new password fields
// OUTPUT: password update confirmation or validation error
// EFFECT: Lets signed-in users rotate their account password after confirming the current one
app.put('/user/password', authenticateToken, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }

    const user = await User.findOne({ _id: req.user.userId });
    if (!user) return res.status(404).json({ error: "User not found" });

    const validPassword = await bcrypt.compare(currentPassword, user.password);
    if (!validPassword) return res.status(401).json({ error: "Invalid current password" });

    if (user.sessionKey !== req.user.sessionKey) return res.status(403).json({ error: "Invalid token" });
    const sessionKey = await replacePassword(user, newPassword, false, req.body.endpoint);
    if (!sessionKey) return res.status(409).json({ error: 'Password already changed' });
    const session = { ...req.user, sessionKey };
    setSessionCookie(req, res, jwt.sign(session, process.env.JWT_SECRET, { expiresIn: '7d' }));
    res.status(200).json({ message: 'Password updated', switchToken: signSwitchToken(session) });
  } catch (err) {
    res.status(500).json({ error: "Failed to update password" });
  }
});

// INPUT: base64 avatar data URL or null to clear
// OUTPUT: update confirmation
// EFFECT: Stores or removes the profile avatar for the signed-in user
app.put('/user/avatar', authenticateToken, async (req, res) => {
  try {
    const avatar = req.body?.avatar ?? null;
    if (avatar !== null) {
      if (typeof avatar !== 'string' || !avatar.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Invalid avatar format' });
      }
      if (avatar.length > 262144) {
        return res.status(400).json({ error: 'Avatar too large (max ~200KB)' });
      }
    }
    await User.findByIdAndUpdate(req.user.userId, { avatar });
    res.status(200).json({ message: 'Avatar updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update avatar' });
  }
});

// INPUT: authenticated email preferences
// OUTPUT: update confirmation or validation error
// EFFECT: Stores opt-in email notification settings for the signed-in account
app.put('/user/email', authenticateToken, async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim();
    const emailNotifications = Boolean(req.body?.emailNotifications);

    if (email && (!email.includes('@') || !email.includes('.'))) {
      return res.status(400).json({ error: "Invalid email" });
    }

    const user = await User.findById(req.user.userId, 'email password');
    if (!user) return res.status(404).json({ error: "User not found" });
    const nextEmail = req.body?.email === undefined ? user.email ?? null : email || null;
    const emailChanged = nextEmail !== (user.email || null);
    if (emailChanged) {
      const currentPassword = String(req.body?.currentPassword ?? '');
      if (!currentPassword) {
        return res.status(400).json({ error: "Current password is required to change the email address" });
      }
      if (!await bcrypt.compare(currentPassword, user.password)) {
        return res.status(400).json({ error: "Invalid current password" });
      }
    }
    const result = await User.updateOne(
      { _id: req.user.userId, sessionKey: req.user.sessionKey ?? null, email: user.email ?? null },
      {
        $set: {
          email: nextEmail,
          emailNotifications: nextEmail ? emailNotifications : false,
          ...(emailChanged && { passwordResetToken: null, passwordResetExpiry: null }),
        },
      },
      { runValidators: true }
    );

    if (!result.matchedCount) return res.status(409).json({ error: 'Email preferences changed' });
    res.status(200).json({ message: 'Email preferences updated' });
  } catch (err) {
    res.status(500).json({ error: "Failed to update email preferences" });
  }
});

// INPUT: account email address
// OUTPUT: generic reset-link status
// EFFECT: Starts password reset without revealing whether the email is registered
app.post('/auth/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim();
    const genericMessage = 'If that email is registered, a reset link has been sent.';

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({ error: 'Email not configured' });
    }

    const user = email ? await User.findOne({ email }) : null;
    if (!user) {
      return res.status(200).json({ message: genericMessage });
    }

    const plainToken = randomBytes(32).toString('hex');
    const passwordResetToken = await bcrypt.hash(plainToken, await bcrypt.genSalt(10));
    const passwordResetExpiry = new Date(Date.now() + 60 * 60 * 1000);
    const result = await User.updateOne(
      { _id: user._id, email },
      { $set: { passwordResetToken, passwordResetExpiry } }
    );
    if (!result.matchedCount) return res.status(200).json({ message: genericMessage });

    const origin = String(process.env.CORS_ORIGIN ?? '').split(',')[0].trim();
    const resetLink = `${origin}/reset-password?token=${plainToken}&email=${encodeURIComponent(email)}`;
    await emailService.sendEmail({
      to: email,
      subject: 'Reset your TaskTide password',
      html: `<p>Use this link to reset your TaskTide password:</p><p><a href="${resetLink}">${resetLink}</a></p>`,
    });

    res.status(200).json({ message: genericMessage });
  } catch (err) {
    res.status(500).json({ error: "Failed to start password reset" });
  }
});

// INPUT: reset email, token, and new password
// OUTPUT: reset confirmation or validation error
// EFFECT: Completes password reset with a hashed single-use token
app.post('/auth/reset-password', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim();
    const token = String(req.body?.token ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }

    const user = email ? await User.findOne({ email }) : null;
    if (!user || !user.passwordResetToken || !user.passwordResetExpiry || user.passwordResetExpiry <= new Date()) {
      return res.status(400).json({ error: "Invalid or expired reset token" });
    }

    const validToken = await bcrypt.compare(token, user.passwordResetToken);
    if (!validToken) {
      return res.status(400).json({ error: "Invalid or expired reset token" });
    }

    if (!await replacePassword(user, newPassword, true)) {
      return res.status(400).json({ error: "Invalid or expired reset token" });
    }

    res.status(200).json({ message: 'Password reset successful' });
  } catch (err) {
    res.status(500).json({ error: "Failed to reset password" });
  }
});

// INPUT: admin email subject and HTML body
// OUTPUT: broadcast send count
// EFFECT: Sends an email update to opted-in users only
app.post('/admin/email-broadcast', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: "Admin access required" });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({ error: 'Email not configured' });
    }

    const subject = String(req.body?.subject ?? '').trim();
    const html = String(req.body?.html ?? '').trim();
    const users = await User.find({ emailNotifications: true, email: { $ne: null } });

    await Promise.all(users.map((user) => emailService.sendEmail({ to: user.email, subject, html })));

    res.status(200).json({ sent: users.length });
  } catch (err) {
    res.status(500).json({ error: "Failed to send email broadcast" });
  }
});

// INPUT: current browser session
// OUTPUT: logout confirmation
// EFFECT: Clears the authenticated planner session cookie from the browser
app.post('/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.status(200).json({ message: 'Logged out' });
});

const restoreHour = 60 * 60 * 1000;
const nonemptyString = value => typeof value === 'string' && Boolean(value.trim());

function recoverable(now) {
  return { $or: [
    { deletedAt: { $gt: new Date(now - restoreHour), $lte: now } },
    { automatic: true, deletedAt: { $gt: getTaskRetentionCutoff(now), $lte: now } },
  ] };
}

async function restoreDeleted(filter, now, username) {
  const result = await Task.updateMany(filter, {
    $set: { deletedAt: null, restoredAt: now, updatedAt: now, restoredBy: username },
    $unset: { deletionId: 1, automatic: 1, cleanup: 1 },
  }, { timestamps: false });
  return result.modifiedCount;
}

function restoreHandler(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch {
      res.status(500).json({ error: 'Task recovery failed' });
    }
  };
}

app.post('/tasks/restore', authenticateToken, restoreHandler(async (req, res) => {
  const keys = Object.keys(req.body ?? {});
  const key = keys[0];
  if (keys.length !== 1 || !['id', 'deletionId'].includes(key) ||
      !nonemptyString(req.body[key]) || (key === 'deletionId' && req.body[key].length > 200)) {
    return res.status(400).json({ error: 'Invalid restore request' });
  }
  const now = new Date();
  const cutoff = new Date(now - restoreHour);
  const filter = { userId: req.user.userId, [key]: req.body[key] };
  const restored = await restoreDeleted({ ...filter, ...recoverable(now) }, now, req.user.username);
  let tooLate = 0;
  try {
    tooLate = await Task.countDocuments({ ...filter, deletedAt: { $ne: null, $lte: cutoff }, $nor: recoverable(now).$or });
  } catch (error) {
    if (!restored) throw error;
  }
  if (restored) return res.json({ restored, tooLate });
  return tooLate ? res.status(410).json({ error: 'Too late' }) : res.status(404).json({ error: 'Nothing to restore' });
}));

async function listDeleted(filter, limit, own = false) {
  const fields = 'id title date beginDate deletedAt deletionId -_id' + (own ? ' type startTime timeZone timeMode automatic' : '');
  const query = Task.find(filter, fields).sort({ deletedAt: -1, id: 1 });
  if (limit) query.limit(limit);
  return (await query.lean()).map(({ id, title, date, beginDate, deletedAt, deletionId, type, startTime, timeZone, timeMode, automatic }) => ({
    ...(own && automatic && { automatic: true }),
    id, title, date: date || beginDate || null, deletedAt, deletionId: deletionId ?? null,
    ...(own && type === 'ONCE' && date !== null && timeZone && { type, startTime, timeZone, timeMode }),
  }));
}

app.get('/tasks/deleted', authenticateToken, restoreHandler(async (req, res) => {
  const now = new Date();
  const cutoff = new Date(now - restoreHour);
  const userId = req.user.userId;
  const [rows, older] = await Promise.all([
    listDeleted({ userId, ...recoverable(now) }, undefined, true),
    Task.countDocuments({ userId, automatic: { $ne: true }, deletedAt: { $gte: getTaskRetentionCutoff(now), $lte: cutoff } }),
  ]);
  res.json({ now, older, tasks: rows.map(task => ({
    ...task, restorableUntil: new Date(task.deletedAt.getTime() + (task.automatic ? 720 : 1) * restoreHour),
  })) });
}));

async function requireCurrentAdmin(req, res, next) {
  const admin = await User.findById(req.user.userId);
  if (!admin || resolveUserRole(admin) !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });
  req.adminUsername = admin.username;
  next();
}

async function findRestoreUser(req, res, next) {
  if (!nonemptyString(req.body?.username)) return res.status(400).json({ error: 'Invalid username' });
  if (req.body.username.includes('\0')) return res.status(404).json({ error: 'No such user' });
  const user = await User.findOne(buildUsernameLookup(req.body.username));
  if (!user) return res.status(404).json({ error: 'No such user' });
  req.restoreUser = user;
  next();
}

const adminRestoreAccess = [authenticateToken, restoreHandler(requireCurrentAdmin)];

app.post('/admin/deleted-tasks', adminRestoreAccess, restoreHandler(findRestoreUser), restoreHandler(async (req, res) => {
  const now = new Date();
  const filter = { userId: req.restoreUser._id, deletedAt: { $gte: getTaskRetentionCutoff(now), $lte: now } };
  const [tasks, total] = await Promise.all([listDeleted(filter, 1000), Task.countDocuments(filter)]);
  res.json({ username: req.restoreUser.username, now, tasks, total });
}));

function validateRestoreIds(req, res, next) {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(nonemptyString))
    return res.status(400).json({ error: 'Invalid ids' });
  next();
}

app.post('/admin/restore', adminRestoreAccess, validateRestoreIds, restoreHandler(findRestoreUser), restoreHandler(async (req, res) => {
  const ids = req.body.ids;
  const now = new Date();
  const restored = await restoreDeleted({
    userId: req.restoreUser._id, id: { $in: ids }, deletedAt: { $gte: getTaskRetentionCutoff(now), $lte: now },
  }, now, req.adminUsername);
  res.json({ restored });
}));

// INPUT: authenticated user id
// OUTPUT: saved task records for that user
// EFFECT: Loads the current planner task state
app.get('/tasks', authenticateToken, async (req, res) => {
  try {
    await cleanupTasksForUser(req.user.userId);
    const compatible = req.get('X-Task-Cleanup') === '1';
    const query = Task.find({ userId: req.user.userId, deletedAt: null },
      { _id: 0, __v: 0, userId: 0, deletedAt: 0, deletionId: 0, restoredAt: 0, restoredBy: 0, automatic: 0, ...(!compatible && { cleanup: 0 }) });
    res.status(200).json(compatible ? await showWarnings(req.user.userId, await query.lean()) : await query);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch" });
  }
});

// INPUT: authenticated user id plus a new task
// OUTPUT: create confirmation
// EFFECT: Persists one task record for the signed-in user
app.post('/tasks', authenticateToken, async (req, res) => {
  try {
    const error = await findTaskWriteError([req.body], req.user.userId);
    if (error) return res.status(400).json({ error });
    await cleanupTasksForUser(req.user.userId);
    const result = await saveNewTask(req.body, req.user.userId, readDeletionIds(req.query.undo));
    if (result === 'ignored') return res.status(200).json({ message: "Deleted later", stored: false });
    res.status(result === 'created' ? 201 : 200).json({ message: result === 'created' ? "Created" : "Already saved" });
  } catch (err) {
    res.status(500).json({ error: "Failed to save" });
  }
});

// INPUT: authenticated user id plus an array of tasks and the deletions they undo
// OUTPUT: { created: number }
// EFFECT: Persists multiple task records for the signed-in user in a single request
const BATCH_IMPORT_MAX = 201;

app.post('/tasks/batch', authenticateToken, async (req, res) => {
  try {
    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    if (tasks.length === 0) return res.status(400).json({ error: 'tasks array is required' });
    if (tasks.length > BATCH_IMPORT_MAX) return res.status(400).json({ error: `Batch size exceeds maximum of ${BATCH_IMPORT_MAX}` });
    const userId = req.user.userId;
    await withWrite(batchWrites, userId, async () => {
      const error = await findTaskWriteError(tasks, userId);
      if (error) return res.status(400).json({ error });
      await cleanupTasksForUser(userId);
      const undo = readDeletionIds(req.body.undo);
      const inserts = [];
      const results = await Promise.allSettled(tasks.map(task => saveNewTask(task, userId, undo, inserts)));
      const failure = results.find(result => result.status === 'rejected');
      if (failure) {
        if (inserts.length) await Task.deleteMany({ userId, $or: inserts });
        throw failure.reason;
      }
      const ignored = results.filter(result => result.value === 'ignored').length;
      res.status(201).json({ created: tasks.length - ignored, ...(ignored && { stored: false }) });
    });
  } catch (err) {
    res.status(500).json({ error: 'Batch import failed' });
  }
});

// INPUT: authenticated user id, task id, and replacement task payload
// OUTPUT: update confirmation or not-found error
// EFFECT: Updates one persisted task record for the signed-in user
app.put('/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const error = await findTaskWriteError([req.body], req.user.userId, { partial: true, id: req.params.id });
    if (error) return res.status(400).json({ error });
    await cleanupTasksForUser(req.user.userId);
    const body = req.body;
    const needsTime = !('startTime' in body) && (body.notifyBefore != null ||
      Object.values(body.occurrenceOverrides ?? {}).some(day => day.notifyBefore != null && day.startTime == null));
    const clearsTime = 'startTime' in body && !body.startTime && body.type !== 'ONCE' && !('occurrenceOverrides' in body);
    const needsDeadline = 'deadlineNotice' in body && (!body.type || !('deadline' in body));
    const previous = needsTime || clearsTime || needsDeadline ? await Task.findOne(
      { id: req.params.id, userId: req.user.userId, deletedAt: null }, 'startTime occurrenceOverrides deadline type') : null;
    const update = buildTaskUpdate(body, req.user.userId, previous);
    if (clearsTime) {
      for (const [day, override] of previous?.occurrenceOverrides ?? []) {
        if (override.notifyBefore != null && !override.startTime) update.$unset[`occurrenceOverrides.${day}.notifyBefore`] = 1;
      }
    }
    const own = { id: req.params.id, userId: req.user.userId };
    const options = { returnDocument: 'after', runValidators: true, ...keepEditTime(update) };
    const writeActive = () => Task.findOneAndUpdate(activeTaskFilter(own, update), update, options);
    const updatedTask = await writeActive() ??
      await Task.findOneAndUpdate({ ...own, automatic: true, deletedAt: { $ne: null },
        updatedAt: { $lte: new Date(update.$set.updatedAt ?? Date.now()) } }, {
        $set: { ...update.$set, restoredAt: new Date() },
        $unset: { ...update.$unset, deletedAt: 1, deletionId: 1, automatic: 1 },
      }, options) ?? (update.$set.updatedAt && await writeActive());

    if (!updatedTask && update.$set.updatedAt && await Task.exists({ ...own, updatedAt: { $gt: new Date(update.$set.updatedAt) } })) {
      return res.json({ stored: false });
    }
    if (!updatedTask) return res.status(404).json({ error: "Task not found" });

    res.status(200).json({ message: "Updated" });
  } catch (err) {
    res.status(500).json({ error: "Failed to update" });
  }
});

// INPUT: authenticated user id and syllabus batch id
// OUTPUT: { deleted: number }
// EFFECT: Removes all tasks belonging to one syllabus import batch for the signed-in user
app.delete('/tasks/batch/:batchId', authenticateToken, async (req, res) => {
  try {
    const result = await Task.updateMany({
      userId: req.user.userId,
      syllabusImportBatchId: req.params.batchId,
      $or: [{ deletedAt: null }, { automatic: true }],
    }, {
      $unset: { automatic: 1, cleanup: 1 },
      $set: { deletedAt: new Date(), deletionId: readDeletionIds(req.query.deletion)[0] ?? randomUUID() },
    });
    res.status(200).json({ deleted: result.modifiedCount ?? result.matchedCount ?? 0 });
  } catch (err) {
    res.status(500).json({ error: 'Batch delete failed' });
  }
});

// INPUT: authenticated user id and task id
// OUTPUT: delete confirmation or not-found error
// EFFECT: Deletes one persisted task record for the signed-in user
app.delete('/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const own = { id: req.params.id, userId: req.user.userId };
    const deletedTask = await Task.findOneAndUpdate(
      { ...own, $or: [{ deletedAt: null }, { automatic: true }] },
      { $unset: { automatic: 1, cleanup: 1 }, $set: { deletedAt: new Date(), deletionId: readDeletionIds(req.query.deletion)[0] ?? randomUUID() } }
    );

    if (!deletedTask && !(await Task.exists(own))) return res.status(404).json({ error: "Task not found" });

    res.status(200).json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete" });
  }
});

// INPUT: authenticated user id
// OUTPUT: saved reminder records for that user
// EFFECT: Loads the reminder list for the signed-in planner session
app.get('/reminders', authenticateToken, async (req, res) => {
  try {
    await cleanupRemindersForUser(req.user.userId);
    const reminders = await Reminder.find({ userId: req.user.userId }, { _id: 0, __v: 0, userId: 0 });
    res.status(200).json(reminders);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch" });
  }
});

// INPUT: authenticated user id plus a new or changed reminder
// OUTPUT: confirmation, stored: false when a later edit is already saved, or a validation or not-found error
// EFFECT: Keeps the later edit of a reminder; the comparison is part of the write, so two devices cannot both win
async function saveReminder(req, res) {
  try {
    const userId = req.user.userId;
    await cleanupRemindersForUser(userId);
    const id = req.params.id ?? req.body?.id;
    if (typeof id !== 'string' || !id.trim() || (req.body?.id !== undefined && req.body.id !== id)) {
      return res.status(400).json({ error: "Invalid reminder id" });
    }
    const now = new Date();
    const { title, content = "", emergency = 5, done = false, createdAt = now.toISOString() } = req.body ?? {};
    if (!title) return res.status(400).json({ error: "Missing reminder title" });
    const time = typeof req.body.updatedAt === 'string' ? Date.parse(req.body.updatedAt) : NaN;
    const updatedAt = time <= now.getTime() ? new Date(time).toISOString() : now.toISOString();
    const fields = { title, content, emergency, done, createdAt, updatedAt };
    const key = { userId, id };
    const update = () => Reminder.updateOne({
      ...key, $or: [{ updatedAt: null }, { updatedAt: { $lte: updatedAt } }, { updatedAt: { $gt: now.toISOString() } }],
    }, { $set: fields }, { runValidators: true });

    let result = await update();
    if (!result.matchedCount && !(await Reminder.exists(key))) {
      if (req.method === 'PUT') return res.status(404).json({ error: "Reminder not found" });
      try {
        await Reminder.create({ ...key, ...fields });
        return res.status(201).json({ message: "Created" });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    if (!result.matchedCount && req.method === 'POST') result = await update();
    if (!result.matchedCount) return res.status(200).json({ message: "Changed later", stored: false });
    res.status(200).json({ message: req.method === 'PUT' ? "Updated" : "Already saved" });
  } catch (err) {
    if (err.name === 'ValidationError' || err.name === 'CastError') {
      return res.status(400).json({ error: "Invalid reminder" });
    }
    res.status(500).json({ error: "Failed to save" });
  }
}

app.post('/reminders', authenticateToken, saveReminder);
app.put('/reminders/:id', authenticateToken, saveReminder);

// INPUT: authenticated user id and reminder id
// OUTPUT: delete confirmation or not-found error
// EFFECT: Deletes one persisted reminder record for the signed-in user
app.delete('/reminders/:id', authenticateToken, async (req, res) => {
  try {
    const deletedReminder = await Reminder.findOneAndDelete({ id: req.params.id, userId: req.user.userId });

    if (!deletedReminder) return res.status(404).json({ error: "Reminder not found" });

    res.status(200).json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete" });
  }
});

// INPUT: authenticated push bootstrap request
// OUTPUT: public VAPID key
// EFFECT: Gives the signed-in frontend the application server key needed to create a PushManager subscription
app.get('/notifications/public-key', authenticateToken, async (req, res) => {
  try {
    res.status(200).json({ publicKey: getPushPublicKey() });
  } catch (err) {
    res.status(500).json({ error: "Failed to load notification settings" });
  }
});

// INPUT: authenticated user id plus one browser push subscription
// OUTPUT: save confirmation or validation error
// EFFECT: Persists one desktop or mobile browser endpoint for background planner notifications
app.post('/notifications/subscriptions', authenticateToken, async (req, res) => {
  try {
    const subscription = normalizePushSubscription(req.body);
    if (!subscription) {
      return res.status(400).json({ error: "Invalid push subscription" });
    }

    subscription.timezone = canonicalTimeZone(subscription.timezone);
    if (!subscription.timezone) return res.status(400).json({ error: 'Invalid time zone' });
    const _id = req.user.userId;
    const { endpoint } = subscription;
    const saved = await withWrite(subscriptionWrites, endpoint, async () => {
      const updatedAt = new Date().toISOString();
      const added = await User.updateOne(
        { _id, sessionKey: req.user.sessionKey ?? null, 'pushSubscriptions.endpoint': { $ne: endpoint } },
        { $push: { pushSubscriptions: { ...subscription, createdAt: updatedAt, updatedAt, notificationHistory: [] } } },
        { runValidators: true }
      );
      if (!added.matchedCount) {
        const fields = Object.entries({ ...subscription, updatedAt }).map(([key, value]) => [`pushSubscriptions.$.${key}`, value]);
        const refreshed = await User.updateOne(
          { _id, sessionKey: req.user.sessionKey ?? null, 'pushSubscriptions.endpoint': endpoint },
          { $set: Object.fromEntries(fields) },
          { runValidators: true }
        );
        if (!refreshed.matchedCount) return false;
      }
      await User.updateMany(
        { _id: { $ne: _id }, 'pushSubscriptions.endpoint': endpoint },
        { $pull: { pushSubscriptions: { endpoint } } }
      );
      return true;
    });
    if (!saved) return res.status(404).json({ error: "User not found" });
    res.status(200).json({ message: "Saved" });
  } catch (err) {
    res.status(500).json({ error: "Failed to save notification subscription" });
  }
});

// INPUT: authenticated user id plus one browser endpoint
// OUTPUT: delete confirmation or validation error
// EFFECT: Stops background pushes for one browser when the user logs out or disables notifications there
app.delete('/notifications/subscriptions', authenticateToken, async (req, res) => {
  try {
    const endpoint = String(req.body?.endpoint ?? '').trim();
    if (!endpoint) {
      return res.status(400).json({ error: "Subscription endpoint is required" });
    }

    await withWrite(subscriptionWrites, endpoint, () => User.updateMany(
      { 'pushSubscriptions.endpoint': endpoint },
      { $pull: { pushSubscriptions: { endpoint } } }
    ));

    res.status(200).json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete notification subscription" });
  }
});

// INPUT: authenticated help-board request
// OUTPUT: role-scoped help questions ordered by recency
// EFFECT: Supplies admins with all help posts and standard users with only their own posts
app.get('/help-questions', authenticateToken, async (req, res) => {
  try {
    const filter = buildHelpQuestionFilter(req.user);
    if (!filter) {
      return res.status(403).json({ error: "Invalid session" });
    }
    const questions = await HelpQuestion.find(filter, { _id: 0, __v: 0, userId: 0 }).sort({ createdAt: -1 });
    res.status(200).json(questions);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch" });
  }
});

// INPUT: authenticated username plus help question payload
// OUTPUT: saved help question or validation error
// EFFECT: Adds one new help post that stays owned by the signed-in user and visible to admins
app.post('/help-questions', authenticateToken, async (req, res) => {
  try {
    const { question } = req.body;
    if (!question || !String(question).trim()) {
      return res.status(400).json({ error: "Question is required" });
    }
    if (!mongoose.Types.ObjectId.isValid(req.user.userId)) {
      return res.status(403).json({ error: "Invalid session" });
    }

    const questionPayload = {
      id: randomUUID(),
      userId: req.user.userId,
      username: req.user.username,
      question: String(question).trim(),
      createdAt: new Date().toISOString(),
    };

    await HelpQuestion.create(questionPayload);

    res.status(201).json({
      id: questionPayload.id,
      username: questionPayload.username,
      question: questionPayload.question,
      createdAt: questionPayload.createdAt,
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to save" });
  }
});

// INPUT: authenticated admin session plus help question id
// OUTPUT: delete confirmation or access error
// EFFECT: Lets admins remove help questions from the review board
app.delete('/help-questions/:id', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: "Admin access required" });
    }

    const deletedQuestion = await HelpQuestion.findOneAndDelete({ id: req.params.id });
    if (!deletedQuestion) {
      return res.status(404).json({ error: "Help question not found" });
    }

    res.status(200).json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete" });
  }
});

const PORT = process.env.PORT || 2676;

// INPUT: environment database connection string
// OUTPUT: Mongoose connection promise
// EFFECT: Connects the backend API to the configured MongoDB instance
function connectDatabase() {
  return mongoose.connect(process.env.MONGODB_URI)
    .then(async () => {
      await Task.init();
      console.log("Connected to MongoDB Atlas");
    })
    .catch(err => console.error("Database connection error:", err));
}

// INPUT: configured port
// OUTPUT: active HTTP server instance
// EFFECT: Starts the planner API process for local or deployed use
function startServer() {
  return app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

if (require.main === module) {
  connectDatabase().then(() => {
    startTaskRetentionScheduler();
    startNotificationScheduler();
    startServer();
  });
}

module.exports = {
  app,
  authenticateToken,
  connectDatabase,
  normalizeTaskWritePayload,
  normalizePushSubscription,
  resolveUserRole,
  startServer,
};
