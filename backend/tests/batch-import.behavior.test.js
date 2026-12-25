// INPUT: /tasks/batch route and Task model
// OUTPUT: behavior coverage for batch task creation
// EFFECT: Verifies authentication, empty-array validation, happy path, and server-error handling
const test = require('node:test');
const assert = require('node:assert/strict');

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

function stubAuth() {
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: '507f1f77bcf86cd799439011', username: 'tom', role: 'USER' });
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

test('behavior: task routes use the standard JSON parser response', async () => {
  for (const [method, path] of [['POST', '/tasks'], ['PUT', '/tasks/task-1']]) {
    const result = await invokeApp(app, path, { method, body: 'sample' });
    assert.equal(result.statusCode, 400);
    assert.match(result.headers['content-type'], /text\/html/);
  }
});
