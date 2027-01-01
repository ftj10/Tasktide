// INPUT: /tasks/batch route and Task model
// OUTPUT: behavior coverage for batch task creation
// EFFECT: Verifies authentication, empty-array validation, happy path, and server-error handling
const test = require('node:test');
const assert = require('node:assert/strict');
const sift = require('sift');

const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { app } = require('../server');
const Task = require('../models/Task');
const { invokeApp } = require('./helpers/http');

const originals = {
  jwtVerify: jwt.verify,
  taskUpdateOne: Task.updateOne.bind(Task),
  taskDeleteMany: Task.deleteMany.bind(Task),
};

function resetStubs() {
  jwt.verify = originals.jwtVerify;
  Task.updateOne = originals.taskUpdateOne;
  Task.deleteMany = originals.taskDeleteMany;
}

test.afterEach(() => {
  resetStubs();
});

const userId = '507f1f77bcf86cd799439011';

function stubAuth() {
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId, username: 'tom', role: 'USER' });
}

const SAMPLE_TASK = {
  id: 'task-abc-1',
  title: 'Midterm',
  type: 'ONCE',
  beginDate: '2026-10-15',
  date: '2026-10-15',
  emergency: 1,
  completedAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

test('behavior: tasks/batch - unauthenticated request returns 401', async () => {
  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: { tasks: [SAMPLE_TASK] },
  });

  assert.equal(result.statusCode, 401);
});

test('behavior: tasks/batch - empty tasks array returns 400', async () => {
  stubAuth();

  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: { tasks: [] },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.json, { error: 'tasks array is required' });
});

test('behavior: tasks/batch - missing tasks field returns 400', async () => {
  stubAuth();

  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: {},
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 400);
});

test('behavior: tasks/batch - batch exceeding 201 tasks returns 400', async () => {
  stubAuth();

  const oversizedBatch = Array.from({ length: 202 }, (_, i) => ({ ...SAMPLE_TASK, id: `task-${i}` }));
  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: { tasks: oversizedBatch },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 400);
  assert.ok(result.json.error.includes('201'));
});

test('behavior: tasks/batch - valid tasks returns 201 with created count', async () => {
  stubAuth();
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.updateOne = async () => ({ upsertedCount: 1, modifiedCount: 0 });

  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: { tasks: [SAMPLE_TASK, { ...SAMPLE_TASK, id: 'task-abc-2', title: 'Final' }] },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json, { created: 2 });
});

test('behavior: tasks/batch accepts 200 assignments with their new parent', async () => {
  stubAuth();
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.updateOne = async () => ({ upsertedCount: 1, modifiedCount: 0 });
  const parent = { ...SAMPLE_TASK, id: 'course', date: null, horizon: 'HORIZON' };
  const assignments = Array.from({ length: 200 }, (_, i) => ({
    ...SAMPLE_TASK, id: String(i).padStart(50, '0'), title: `Assignment ${i} [CPSC 340 101 2026W2]`,
    parentId: parent.id, endDate: SAMPLE_TASK.date, horizon: null, trackCompletion: true,
    location: '', description: '', startTime: '', endTime: '', mapProvider: 'google',
    recurrence: { frequency: 'NONE', interval: 1, until: null }, occurrenceOverrides: {},
  }));
  const body = { tasks: [parent, ...assignments] };
  assert.ok(Buffer.byteLength(JSON.stringify(body)) > 100 * 1024);
  assert.equal((await invokeApp(app, '/tasks', { method: 'POST', body })).statusCode, 413);
  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST', body, headers: { Authorization: 'Bearer valid-token' },
  });
  assert.equal(result.statusCode, 201);
  assert.equal(result.json.created, 201);
  assert.equal((await invokeApp(app, '/tasks/batch', { method: 'POST', body })).statusCode, 401);
  const oversized = { tasks: [{ ...parent, description: 'a'.repeat(1024 * 1024) }] };
  assert.equal((await invokeApp(app, '/tasks/batch', { method: 'POST', body: oversized })).statusCode, 413);
});

test('behavior: tasks/batch - syllabusImportBatchId is forwarded to each task payload', async () => {
  stubAuth();
  Task.deleteMany = async () => ({ deletedCount: 0 });

  const capturedPayloads = [];
  Task.updateOne = async (filter, update) => {
    capturedPayloads.push(update.$set);
    return { upsertedCount: 1, modifiedCount: 0 };
  };

  const batchId = 'batch-uuid-test-1';
  const taskWithBatch = { ...SAMPLE_TASK, syllabusImportBatchId: batchId };

  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: { tasks: [taskWithBatch] },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 201);
  assert.equal(capturedPayloads[0].syllabusImportBatchId, batchId);
});

test('behavior: tasks/batch - database error returns 500', async () => {
  stubAuth();
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.updateOne = async () => { throw new Error('DB connection lost'); };

  const result = await invokeApp(app, '/tasks/batch', {
    method: 'POST',
    body: { tasks: [SAMPLE_TASK] },
    headers: { Authorization: 'Bearer valid-token' },
  });

  assert.equal(result.statusCode, 500);
  assert.deepEqual(result.json, { error: 'Batch import failed' });
});

const batch = Array.from({ length: 5 }, (_, i) => ({ ...SAMPLE_TASK, id: `import-${i + 1}` }));
const headers = { Authorization: 'Bearer valid-token' };
const importBatch = (tasks = batch, auth = headers) => invokeApp(app, '/tasks/batch', { method: 'POST', body: { tasks }, headers: auth });

function mockBatchStore(t, beforeRemoval) {
  stubAuth();
  const docs = [];
  t.mock.method(Task, 'updateOne', async (filter, update, options) => {
    const existing = docs.find(sift(filter));
    if (!existing && !options.upsert) return { matchedCount: 0 };
    if (!existing && docs.some(doc => doc.id === filter.id && doc.userId === filter.userId)) {
      throw Object.assign(new Error('Duplicate task'), { code: 11000 });
    }
    const updatedAt = options.timestamps?.updatedAt === false ? new Date(update.$set.updatedAt) : new Date();
    const saved = { ...update.$set, updatedAt };
    if (existing) Object.assign(existing, saved);
    else docs.push(saved);
    return { upsertedCount: existing ? 0 : 1 };
  });
  const remove = async filter => {
    const matches = sift(filter);
    for (const doc of docs.filter(matches)) docs.splice(docs.indexOf(doc), 1);
  };
  t.mock.method(Task, 'deleteMany', remove);
  if (beforeRemoval) Task.deleteMany.mock.mockImplementationOnce(async filter => {
    await beforeRemoval();
    return remove(filter);
  }, 1);
  return docs;
}

function failThirdWrite(t, beforeRemoval) {
  const docs = mockBatchStore(t, beforeRemoval);
  Task.updateOne.mock.mockImplementationOnce(async () => { throw new Error('Write failed'); }, 2);
  return docs;
}

async function startHeldImport(t, tasks = batch) {
  const docs = mockBatchStore(t);
  const third = Promise.withResolvers();
  Task.updateOne.mock.mockImplementationOnce(() => third.promise, 2);
  const first = importBatch(tasks);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(docs.map(doc => doc.id), ['import-1', 'import-2', 'import-4', 'import-5']);
  return { docs, first, fail: () => third.reject(new Error('Write failed')) };
}

test('behavior: overlapping retry saves all five tasks once after the first batch fails', async t => {
  const { docs, first, fail } = await startHeldImport(t);
  const retry = importBatch();
  await new Promise(resolve => setImmediate(resolve));
  fail();
  assert.equal((await first).statusCode, 500);
  assert.equal((await retry).statusCode, 201);
  assert.deepEqual(docs.map(doc => doc.id).sort(), batch.map(task => task.id));
});

test('behavior: failed batch keeps a task edited on another device and removes untouched inserts', async t => {
  const tasks = batch.map(task => ({ ...task }));
  tasks[0].updatedAt = '2026-01-01T00:00:00.000Z';
  delete tasks[1].updatedAt;
  tasks[4].updatedAt = new Date(Date.now() + 60000).toISOString();
  const { docs, first, fail } = await startHeldImport(t, tasks);
  const edited = docs[0];
  edited.title = 'Edited';
  edited.updatedAt = new Date(tasks[3].updatedAt);
  fail();
  assert.equal((await first).statusCode, 500);
  assert.deepEqual(docs, [edited]);
});

test('behavior: only the same user waits while a batch write is pending', async t => {
  const { docs, first, fail } = await startHeldImport(t);
  const retry = importBatch();
  const other = '507f1f77bcf86cd799439012';
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: token === 'other' ? other : userId, username: 'tom', role: 'USER' });
  const second = importBatch(batch, { Authorization: 'Bearer other' });
  await new Promise(resolve => setImmediate(resolve));
  const counts = [userId, other].map(id => docs.filter(doc => doc.userId === id).length);
  fail();
  assert.equal((await first).statusCode, 500);
  assert.equal((await retry).statusCode, 201);
  assert.equal((await second).statusCode, 201);
  assert.deepEqual(counts, [4, 5]);
});

test('behavior: next batch waits for removal and can save after the failed import', async t => {
  const removal = Promise.withResolvers();
  const cleaning = Promise.withResolvers();
  const docs = failThirdWrite(t, () => {
    cleaning.resolve();
    return removal.promise;
  });
  const first = importBatch();
  await cleaning.promise;
  const next = importBatch();
  await new Promise(resolve => setImmediate(resolve));
  const writes = Task.updateOne.mock.callCount();
  removal.resolve();
  assert.equal((await first).statusCode, 500);
  assert.equal((await next).statusCode, 201);
  assert.equal(writes, 5);
  assert.deepEqual(docs.map(doc => doc.id).sort(), batch.map(task => task.id));
});

test('behavior: tasks/batch removes all new tasks when the third of five writes fails', async t => {
  const docs = failThirdWrite(t);
  const result = await importBatch();
  assert.equal(result.statusCode, 500);
  assert.deepEqual(result.json, { error: 'Batch import failed' });
  assert.deepEqual(docs, []);

  t.mock.method(Task, 'find', filter => ({ sort: () => ({ lean: () => docs.filter(sift(filter)) }) }));
  t.mock.method(Task, 'countDocuments', async filter => docs.filter(sift(filter)).length);
  const deleted = await invokeApp(app, '/tasks/deleted', { headers });
  assert.equal(deleted.statusCode, 200);
  assert.deepEqual(deleted.json.tasks, []);
  assert.equal(deleted.json.older, 0);
});

test('behavior: failed batch keeps existing, ignored, unrelated and other users’ tasks', async t => {
  const docs = failThirdWrite(t);
  const existing = { id: batch[0].id, userId, title: 'Before' };
  const ignored = { id: batch[4].id, userId, title: 'Later', updatedAt: new Date(Date.now() + 60000) };
  const unrelated = { id: 'unrelated', userId };
  const other = { id: batch[1].id, userId: 'another-user', updatedAt: new Date(batch[1].updatedAt) };
  docs.push(existing, ignored, unrelated, other);

  assert.equal((await importBatch()).statusCode, 500);
  assert.deepEqual(docs, [existing, ignored, unrelated, other]);
  assert.equal(existing.title, batch[0].title);
  assert.equal(ignored.title, 'Later');
});

test('behavior: failed batch waits for a late insert before cleanup and response', async t => {
  const docs = failThirdWrite(t);
  let inserted = false;
  Task.updateOne.mock.mockImplementationOnce(async (filter, update) => {
    await new Promise(resolve => setImmediate(resolve));
    docs.push({ ...update.$set, updatedAt: new Date(update.$set.updatedAt) });
    inserted = true;
    return { upsertedCount: 1 };
  }, 4);
  assert.equal((await importBatch()).statusCode, 500);
  assert.equal(inserted, true);
  assert.deepEqual(docs, []);
});

for (const cleanupFails of [false, true]) {
  test(`behavior: retry saves five tasks once after cleanup ${cleanupFails ? 'fails' : 'succeeds'}`, async t => {
    const docs = failThirdWrite(t);
    if (cleanupFails) {
      Task.deleteMany.mock.mockImplementationOnce(async () => { throw new Error('Cleanup failed'); }, 1);
    }
    const failed = await importBatch();
    assert.equal(failed.statusCode, 500);
    assert.deepEqual(failed.json, { error: 'Batch import failed' });
    assert.equal(docs.length, cleanupFails ? 4 : 0);

    const retry = await importBatch();
    assert.equal(retry.statusCode, 201);
    assert.deepEqual(retry.json, { created: 5 });
    assert.deepEqual(docs.map(doc => doc.id).sort(), batch.map(task => task.id));
  });
}

test('behavior: successful batch counts saved and new tasks and reports ignored tasks', async t => {
  const docs = mockBatchStore(t);
  docs.push({ id: batch[0].id, userId }, { id: batch[1].id, userId, updatedAt: new Date(Date.now() + 60000) });
  const result = await importBatch();
  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json, { created: 4, stored: false });
});

test('behavior: task writes validate the whole request before retention and persistence', async (t) => {
  stubAuth();
  const cleanup = t.mock.method(Task, 'deleteMany', async () => ({}));
  const create = t.mock.method(Task, 'updateOne', async () => ({ upsertedCount: 1 }));
  const update = t.mock.method(Task, 'findOneAndUpdate', async () => ({}));
  for (const [path, method] of [['/tasks', 'POST'], ['/tasks/batch', 'POST'], ['/tasks/task-1', 'PUT']]) {
    const send = task => invokeApp(app, path, {
      method,
      headers: { Authorization: 'Bearer valid-token' },
      body: path === '/tasks/batch' ? { tasks: [SAMPLE_TASK, task] } : task,
    });
    const cases = [
      ...['$field', 'group.field'].map(key => [{ ...SAMPLE_TASK, [key]: true }, 'Invalid task']),
      [{ ...SAMPLE_TASK, occurrenceOverrides: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [i, {}])) }, 'Too many changed days'],
      [[], 'Invalid task'],
      [{ ...SAMPLE_TASK, title: '  ' }, 'Invalid title'],
      ...[13, false].map(title => [
        { ...SAMPLE_TASK, occurrenceOverrides: { '2026-10-15': { title } } }, 'Invalid title',
      ]),
      ...[0, 8, 2.5, '2'].map(weekday => [{ ...SAMPLE_TASK, weekday }, 'Invalid weekday']),
    ];
    if (path === '/tasks/batch') cases.push(['sample', 'Invalid task']);
    if (method === 'POST') cases.push(
      [{ id: 'task-1' }, 'Invalid title'],
      ...[undefined, ' ', 1].map(id => [{ ...SAMPLE_TASK, id }, 'Invalid id']),
    );
    const calls = () => [cleanup, create, update].map(fn => fn.mock.callCount());
    const before = calls();
    for (const [task, error] of cases) {
      const response = await send(task);
      assert.equal(response.statusCode, 400);
      assert.deepEqual(response.json, { error });
    }
    assert.deepEqual(calls(), before);
    const changes = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [i, { title: [null, '', '  '][i % 3] }]));
    assert.equal((await send({ ...SAMPLE_TASK, occurrenceOverrides: changes })).statusCode, method === 'PUT' ? 200 : 201);
    for (const weekday of [undefined, null, 1, 7]) {
      const task = method === 'PUT' ? {} : SAMPLE_TASK;
      const response = await send({ ...task, weekday, occurrenceOverrides: { '2026-10-15': { deleted: true } } });
      assert.equal(response.statusCode, method === 'PUT' ? 200 : 201);
    }
  }
});

test('behavior: task routes return only the status for invalid JSON', async () => {
  for (const [method, path] of [['POST', '/tasks'], ['PUT', '/tasks/task-1']]) {
    const result = await invokeApp(app, path, { method, body: 'sample' });
    assert.equal(result.statusCode, 400);
    assert.equal(result.text, '');
  }
});
