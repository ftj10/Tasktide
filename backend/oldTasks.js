const { randomUUID } = require('node:crypto');
const Task = require('./models/Task');
const User = require('./models/User');

const day = 86400000;
const ymd = time => new Date(time).toISOString().slice(0, 10);
const open = { completedAt: null, deletedAt: null, done: { $ne: true } };

function lastDay(task) {
  if (task.type !== 'ONCE' || !task.date || task.trackCompletion === false || task.done || task.completedAt || task.deletedAt) return;
  const dates = [task.date, task.endDate, task.deadline].filter(Boolean);
  if (dates.some(date => !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || ymd(date) !== date)) return;
  const edit = +new Date(task.updatedAt);
  if (!Number.isFinite(edit)) return;
  return Math.max(edit, ...dates.map(Date.parse));
}

// INPUT: an account and the tasks going to a compatible app
// OUTPUT: tasks with server dates and receipt tokens for new warnings
// EFFECT: Prepares warnings without changing edit times or deleting tasks
async function showWarnings(userId, tasks, now = new Date()) {
  const user = await User.findById(userId, 'cleanupEnabled cleanupRevision');
  const enabled = !!user && user.cleanupEnabled !== false;
  const revision = user?.cleanupRevision ?? 'initial';
  const parents = new Set(tasks.filter(t => !t.completedAt && !t.done).map(t => t.parentId));
  const token = randomUUID();
  const pending = [];
  const after = ymd(+now + 30 * day);
  for (const task of tasks) {
    const { cleanup } = task;
    delete task.cleanup;
    if (!enabled) { task.cleanupDisabled = true; continue; }
    const last = lastDay(task);
    if (last == null || parents.has(task.id) || last + 60 * day > +now) continue;
    if (cleanup?.revision === revision && cleanup.confirmed) {
      task.cleanupAfter = cleanup.after;
    } else {
      pending.push({ id: task.id, updatedAt: task.updatedAt });
      task.cleanupAfter = after;
      task.cleanupToken = token;
    }
  }
  if (pending.length) {
    await Task.updateMany({ userId, ...open, $or: pending,
      $and: [{ $or: [{ 'cleanup.revision': { $ne: revision } }, { 'cleanup.confirmed': { $ne: true } }] }] },
    { $set: { cleanup: { token, after, revision, confirmed: false } } }, { timestamps: false });
  }
  return tasks;
}

async function confirmWarnings(userId, token, now = new Date()) {
  if (typeof token !== 'string' || !token) return;
  await Task.updateMany({ userId, ...open, 'cleanup.token': token, 'cleanup.after': { $gte: ymd(+now + 30 * day) } },
    { $set: { 'cleanup.confirmed': true } }, { timestamps: false });
}

// INPUT: current time
// OUTPUT: completion of the background cleanup
// EFFECT: Soft-deletes only unchanged, warned tasks after the last time zone has passed the displayed date
async function cleanOldTasks(now = new Date()) {
  const due = { ...open, 'cleanup.confirmed': true, 'cleanup.after': { $lt: ymd(+now - day / 2) } };
  const tasks = await Task.find(due, 'id userId date deadline endDate type trackCompletion updatedAt cleanup').lean();
  const deletionId = randomUUID();
  for (const task of tasks) {
    const last = lastDay(task);
    if (last == null || last + 90 * day > +now) continue;
    const { userId, id, updatedAt, cleanup } = task;
    if (await Task.exists({ userId, parentId: id, ...open })) continue;
    const user = await User.findById(userId, 'cleanupEnabled cleanupRevision');
    if (!user || user.cleanupEnabled === false || (user.cleanupRevision ?? 'initial') !== cleanup.revision) continue;
    await Task.updateMany({ ...due, userId, id, updatedAt, 'cleanup.token': cleanup.token },
      { $set: { automatic: true, deletedAt: now, deletionId }, $unset: { cleanup: 1 } }, { timestamps: false });
  }
}

module.exports = { showWarnings, confirmWarnings, cleanOldTasks };
