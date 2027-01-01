const test = require('node:test');
const assert = require('node:assert/strict');
const sift = require('sift');
const { showWarnings, confirmWarnings, cleanOldTasks } = require('../oldTasks');
const Task = require('../models/Task');
const User = require('../models/User');

const day = n => new Date(Date.UTC(2026, 0, 1 + n, 12));
const date = n => day(n).toISOString().slice(0, 10);
const task = fields => ({ id: 'x', userId: 'u', type: 'ONCE', date: date(0), updatedAt: day(-1), ...fields });
let docs, user;
test.beforeEach(t => {
  docs = [task()];
  user = {};
  t.mock.method(User, 'findById', async () => user);
  t.mock.method(Task, 'find', filter => ({ lean: async () => docs.filter(sift(filter)).map(row => ({ ...row })) }));
  t.mock.method(Task, 'exists', async filter => docs.some(sift(filter)));
  t.mock.method(Task, 'updateMany', async (filter, change) => {
    const rows = docs.filter(sift(filter));
    for (const row of rows) {
      if (change.$set['cleanup.confirmed']) row.cleanup.confirmed = true;
      else Object.assign(row, change.$set);
      for (const key of Object.keys(change.$unset ?? {})) delete row[key];
    }
    return { matchedCount: rows.length };
  });
});
const load = n => showWarnings('u', docs.map(row => ({ ...row })), day(n));

test('only acknowledged warnings can expire, after the entire date in UTC-12', async () => {
  assert.equal((await load(59))[0].cleanupAfter, undefined);
  const [row] = await load(60);
  assert.equal(row.cleanupAfter, date(90));
  await cleanOldTasks(day(93));
  assert.ok(!docs[0].deletedAt);
  const [returned] = await load(93);
  assert.equal(returned.cleanupAfter, date(123));
  await confirmWarnings('other', returned.cleanupToken, day(93));
  await confirmWarnings('u', row.cleanupToken, day(93));
  assert.equal(docs[0].cleanup.confirmed, false);
  await confirmWarnings('u', returned.cleanupToken, day(93));
  assert.equal(docs[0].cleanup.confirmed, true);
  await cleanOldTasks(day(123));
  assert.ok(!docs[0].deletedAt);
  await cleanOldTasks(day(124));
  assert.equal(+docs[0].deletedAt, +day(124));
  assert.equal(docs[0].automatic, true);
  await cleanOldTasks(day(125));
  assert.equal(+docs[0].deletedAt, +day(124));
});

test('later dates, edits, older formats and parents with open steps are protected', async () => {
  docs = [{ date: null }, { type: 'TEMPORARY' }, { type: 'RECURRING' }, { done: true }, { completedAt: day(5) },
    { trackCompletion: false }, { deadline: date(200) }, { endDate: date(70) }, { updatedAt: day(80) },
    { date: date(65) }, { date: '2026-02-31' }, { id: 'parent' }, { parentId: 'parent', date: null }]
    .map((fields, i) => task({ id: String(i), ...fields }));
  assert.ok((await load(93)).every(row => !row.cleanupAfter));
});

test('a new step, turning cleanup off and changing the preference revision prevent deletion', async () => {
  await load(60);
  docs[0].cleanup.confirmed = true;
  docs.push(task({ id: 'step', parentId: 'x', date: null }));
  await cleanOldTasks(day(93));
  assert.ok(!docs[0].deletedAt);
  docs.pop();
  user.cleanupEnabled = false;
  await cleanOldTasks(day(94));
  assert.ok(!docs[0].deletedAt);
  user = { cleanupRevision: 'new' };
  await cleanOldTasks(day(95));
  assert.ok(!docs[0].deletedAt);
  assert.equal((await load(95))[0].cleanupAfter, date(125));
});

test('an edit on another device between selection and removal survives', async () => {
  const [row] = await load(60);
  await confirmWarnings('u', row.cleanupToken, day(60));
  Task.exists.mock.mockImplementation(async () => {
    docs[0].updatedAt = day(92);
    delete docs[0].cleanup;
    return false;
  });
  await cleanOldTasks(day(93));
  assert.ok(!docs[0].deletedAt);
  assert.equal((await load(151))[0].cleanupAfter, undefined);
  assert.equal((await load(152))[0].cleanupAfter, date(182));
});

test('an interrupted cleanup leaves only remaining tasks for the next run', async () => {
  docs.push(task({ id: 'y' }));
  const [row] = await load(60);
  await confirmWarnings('u', row.cleanupToken, day(60));
  Task.exists.mock.mockImplementationOnce(async () => false);
  Task.exists.mock.mockImplementationOnce(async () => { throw new Error('interrupted'); }, 1);
  await assert.rejects(cleanOldTasks(day(92)), /interrupted/);
  await cleanOldTasks(day(93));
  assert.deepEqual(docs.map(row => +row.deletedAt), [+day(92), +day(93)]);
});
