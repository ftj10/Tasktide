const test = require('node:test');
const assert = require('node:assert/strict');
const { inspect } = require('node:util');
const jwt = require('jsonwebtoken');
const sift = require('sift');
const { app } = require('../server');
const User = require('../models/User');
const { invokeApp } = require('./helpers/http');

const path = '/training-examples';
const sample = { words: 'Read', taskList: '', answer: 'answer', changes: [{ action: 'add' }], language: 'en' };
const call = (method, url = path, body, headers = { Authorization: 'Bearer token' }) =>
  invokeApp(app, url, { method, body, headers });
const TrainingExample = require('../models/TrainingExample');
let users, session, docs;
test.beforeEach(t => {
  docs = [];
  t.mock.method(TrainingExample, 'countDocuments', async filter => docs.filter(sift(filter)).length);
  t.mock.method(TrainingExample, 'deleteMany', async filter => { docs = docs.filter(item => !sift(filter)(item)); });
  t.mock.method(TrainingExample, 'create', async data => docs.push(data));
  users = { a: { username: 'ann' }, b: { username: 'bob', shareTraining: false } };
  session = { userId: 'a', username: 'ann', role: 'USER' };
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: users[id].username, role: session.role }));
  t.mock.method(jwt, 'verify', (_, __, callback) => callback(null, session));
  t.mock.method(User, 'findOne', async ({ _id }) => users[_id]);
  t.mock.method(User, 'updateOne', async ({ _id }, { $set }) => {
    Object.assign(users[_id], $set);
    return { matchedCount: 1 };
  });
});

test('sharing defaults on, only false disables it, and the setting is private to the signed-in user', async () => {
  const read = async () => (await call('GET', '/user/me')).json.shareTraining;
  assert.equal(await read(), true);
  for (const shareTraining of [null, 'false', {}, 0, undefined]) {
    assert.equal((await call('PUT', '/user/training', { shareTraining })).statusCode, 400);
  }
  for (const shareTraining of [false, true]) {
    assert.equal((await call('PUT', '/user/training', { shareTraining, userId: 'b' })).statusCode, 200);
    assert.equal(await read(), shareTraining);
    assert.equal(users.b.shareTraining, false);
  }
  assert.equal((await call('PUT', '/user/training', { shareTraining: false }, {})).statusCode, 401);
});

test('stores only the allowed text and ignores forged ownership and timestamps', async () => {
  const changes = [{ $set: { 'a.b': 1 } }];
  const result = await call('POST', path, { ...sample, changes, userId: 'b', extra: 1, createdAt: 0, source: 'unknown' });
  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json, { stored: true });
  assert.ok(docs[0].createdAt instanceof Date && docs[0].createdAt > 0);
  assert.deepEqual(docs[0], { ...sample, changes: JSON.stringify(changes), userId: 'a', source: null, createdAt: docs[0].createdAt });
  for (const source of ['chatgpt', 'claude', 'gemini', 'copilot', 'deepseek', 'other', undefined, {}]) {
    await call('POST', path, { ...sample, language: 'zh', source });
    assert.equal(docs.at(-1).source, typeof source === 'string' ? source : null);
  }
});

test('checks the current setting again even after a previous read', async () => {
  assert.equal((await call('GET', '/user/me')).json.shareTraining, true);
  await call('PUT', '/user/training', { shareTraining: false });
  const result = await call('POST', path, sample);
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { stored: false });
  assert.equal(docs.length, 0);
});

test('rejects invalid text, changes and languages without writes', async () => {
  for (const patch of [{ words: ' ' }, { words: 1 }, { answer: null }, { answer: '\t' }, { taskList: [] },
    { language: 'fr' }, { changes: {} }, { changes: [] }, { changes: [null] }, { changes: [[]] },
    { changes: [{}, 'x'] }, { changes: Array(101).fill({}) }]) {
    assert.equal((await call('POST', path, { ...sample, ...patch })).statusCode, 400);
  }
  assert.equal(docs.length, 0);
  assert.equal((await call('POST', path, { ...sample, changes: Array(100).fill({}) })).statusCode, 201);
});

test('only the example POST accepts 200 KB and stops at 256 KB', async () => {
  const large = { ...sample, words: 'a'.repeat(200 * 1024) };
  assert.equal((await call('POST', path, large)).statusCode, 201);
  assert.equal((await call('POST', path, { ...sample, words: 'a'.repeat(256 * 1024) })).statusCode, 413);
  assert.equal((await call('DELETE', path, large)).statusCode, 413);
  assert.equal((await call('PUT', '/user/training', { words: 'b'.repeat(102401) })).statusCode, 413);
});

test('limits each account to 50 in a rolling day including simultaneous requests', async () => {
  docs.push({ userId: 'a', createdAt: new Date(Date.now() - 86401000) });
  docs.push({ userId: 'b', createdAt: new Date() });
  for (let n = 0; n < 49; n++) assert.equal((await call('POST', path, sample)).statusCode, 201);
  const results = await Promise.all([call('POST', path, sample), call('POST', path, sample)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [201, 429]);
  assert.equal(docs.length, 52);
});

test('requires login, has no read route even for admins, and deletes only owned examples', async () => {
  docs.push({ userId: 'a' }, { userId: 'a' }, { userId: 'b' });
  for (const method of ['POST', 'DELETE']) assert.equal((await call(method, path, sample, {})).statusCode, 401);
  session.role = 'ADMIN';
  assert.equal((await call('GET')).statusCode, 404);
  assert.equal((await call('DELETE', path, { userId: 'b' })).statusCode, 200);
  assert.deepEqual(docs, [{ userId: 'b' }]);
});

test('backs up and restores example text and clears examples when restoring an older backup', async () => {
  const { createBackupPayload, restoreCollectionsFromPayload } = require('../backup');
  const empty = { find: () => ({ lean: async () => [] }), deleteMany: async () => {} };
  const models = { AiKey: empty, User: empty, Task: empty, Reminder: empty, HelpQuestion: empty, TrainingExample: {
    find: () => ({ lean: async () => [...docs] }), deleteMany: async () => { docs = []; },
    insertMany: async rows => docs.push(...rows),
  } };
  await call('POST', path, sample);
  const payload = await createBackupPayload({ models });
  assert.deepEqual(payload.collections.trainingExamples, docs);
  docs = [];
  await restoreCollectionsFromPayload({ payload, models });
  assert.equal(docs[0].changes, JSON.stringify(sample.changes));
  delete payload.collections.trainingExamples;
  await restoreCollectionsFromPayload({ payload, models });
  assert.deepEqual(docs, []);
});

test('a missing preference is absent from new and hydrated user writes', () => {
  const data = { _id: '507f1f77bcf86cd799439011', username: 'ann', password: 'old' };
  const fresh = new User(data);
  assert.equal(fresh.shareTraining, undefined);
  assert.equal(Object.hasOwn(fresh.toObject(), 'shareTraining'), false);
  const existing = User.hydrate(data);
  assert.equal(existing.shareTraining, undefined);
  existing.password = 'changed';
  const changes = existing.$getChanges();
  assert.equal(changes.$set.password, 'changed');
  assert.equal(Object.values(changes).some(fields => Object.hasOwn(fields, 'shareTraining')), false);
});

test('training examples have a compound index for account and creation date', () => {
  assert.ok(TrainingExample.schema.indexes().some(([keys]) =>
    JSON.stringify(Object.entries(keys)) === JSON.stringify([['userId', 1], ['createdAt', 1]])));
});

test('example text stays out of console output even when saving fails', async t => {
  const messages = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    t.mock.method(console, method, (...args) => messages.push(inspect(args, { depth: null })));
  }
  const example = { ...sample, words: 'private words marker', taskList: 'private list marker',
    answer: 'private answer marker', changes: [{ action: 'add', title: 'private change marker' }] };
  assert.equal((await call('POST', path, example)).statusCode, 201);
  t.mock.method(TrainingExample, 'create', async () => { throw new Error(JSON.stringify(example)); });
  assert.equal((await call('POST', path, example)).statusCode, 500);
  assert.doesNotMatch(messages.join('\n'), /private (words|list|answer|change) marker/);
});

test('key prefixes anywhere in training data skip storage before validation', async () => {
  for (const prefix of ['SK-Ant-', 'sK-pRoJ-']) {
    const value = 'pasted ' + prefix + ' here';
    for (const patch of [...Object.keys({ ...sample, source: '' }).map(field => ({ [field]: value })),
      { changes: [{ nested: [[{ value }]] }] }, { extra: { [value]: 1 } }]) {
      const result = await call('POST', path, { ...sample, ...patch });
      assert.equal(result.statusCode, 200);
      assert.deepEqual(result.json, { stored: false });
    }
  }
  assert.equal(docs.length, 0);
});

test('a deeply nested pasted key is still skipped', async () => {
  const rawBody = '{"extra":' + '['.repeat(12000) + '"SK-ANT-"' + ']'.repeat(12000) + '}';
  const result = await invokeApp(app, path, { method: 'POST', headers: { Authorization: 'Bearer token' }, rawBody });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { stored: false });
  assert.equal(docs.length, 0);
});
