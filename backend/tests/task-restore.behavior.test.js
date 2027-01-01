const test = require('node:test');
const assert = require('node:assert/strict');
const sift = require('sift');
const jwt = require('jsonwebtoken');
const { app } = require('../server');
const Task = require('../models/Task');
const User = require('../models/User');
const { invokeApp } = require('./helpers/http');

let docs, session;
const ago = minutes => new Date(Date.now() - minutes * 60000);
const task = (id, minutes, fields) => ({ id, title: id, userId: '1', deletedAt: ago(minutes), ...fields });
const call = (path, body, headers = { Authorization: 'Bearer token' }) =>
  invokeApp(app, path, { method: body ? 'POST' : 'GET', headers, body });
test.beforeEach(t => {
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: 'ann' }));
  docs = [];
  session = { userId: '1', username: 'ann', role: 'USER' };
  t.mock.method(jwt, 'verify', (_, __, callback) => callback(null, session));
  t.mock.method(Task, 'updateMany', async (filter, update) => {
    const found = docs.filter(sift(filter));
    for (const doc of found) {
      Object.assign(doc, update.$set);
      for (const key of Object.keys(update.$unset)) delete doc[key];
    }
    return { modifiedCount: found.length };
  });
  t.mock.method(Task, 'countDocuments', async filter => docs.filter(sift(filter)).length);
});

test('the restore update accepts 59 minutes and refuses 61 minutes', async () => {
  docs.push(task('recent', 59), task('old', 61));
  assert.equal((await call('/tasks/restore', { id: 'recent' })).statusCode, 200);
  assert.equal(docs[0].deletedAt, null);
  assert.equal((await call('/tasks/restore', { id: 'old' })).statusCode, 410);
  assert.ok(docs[1].deletedAt);
});

test('group restores keep all scheduling details and count expired members', async () => {
  const fields = { timeZone: 'Asia/Kolkata', timeMode: 'keep', done: true, description: 'private', parentId: 'p', deadline: '2026-12-26', occurrenceOverrides: { monday: { deleted: true } } };
  docs.push(...[2, 3, 65].map((age, i) => task(String(i), age, { ...fields, deletionId: 'g' })));
  assert.deepEqual((await call('/tasks/restore', { deletionId: 'g' })).json, { restored: 2, tooLate: 1 });
  for (const doc of docs.slice(0, 2)) {
    assert.equal(doc.restoredBy, 'ann');
    assert.ok(doc.restoredAt instanceof Date);
    assert.deepEqual(doc.restoredAt, doc.updatedAt);
    assert.equal('deletionId' in doc, false);
    for (const [key, value] of Object.entries(fields)) assert.deepEqual(doc[key], value);
  }
});

test('restore rejects invalid selectors and isolates owners', async () => {
  docs.push(task('x', 1, { userId: '2', deletionId: 'g' }));
  for (const body of [{}, { id: 'x', deletionId: 'g' }, { id: {} }, { deletionId: 2 }, { id: ' ' }])
    assert.equal((await call('/tasks/restore', body)).statusCode, 400);
  for (const body of [{ id: 'x' }, { deletionId: 'g' }])
    assert.equal((await call('/tasks/restore', body)).statusCode, 404);
});

function mockList(t) {
  t.mock.method(Task, 'find', filter => {
    let rows = docs.filter(sift(filter));
    return {
      sort(order) { rows.sort((a, b) => order.deletedAt * (a.deletedAt - b.deletedAt)); return this; },
      limit(n) { rows = rows.slice(0, n); return this; },
      lean() { return rows; },
    };
  });
}

test('recent list shows only public fields and counts older retained deletions', async t => {
  mockList(t);
  const schedule = { type: 'ONCE', startTime: '22:00', timeZone: 'America/Vancouver', timeMode: 'follow' };
  docs.push(task('b', 59), task('a', 2, { beginDate: '2026-12-01', description: 'private', ...schedule }),
    task('old', 61), task('expired', 31*1440), task('other', 5, { userId: '2' }));
  const { json } = await call('/tasks/deleted');
  assert.deepEqual(json.tasks.map(row => row.id), ['a', 'b']);
  assert.ok(Date.parse(json.now));
  assert.equal(json.older, 1);
  assert.deepEqual(json.tasks[0], { ...schedule, id: 'a', title: 'a', deletionId: null, date: '2026-12-01',
    deletedAt: docs[1].deletedAt.toISOString(), restorableUntil: new Date(+docs[1].deletedAt + 3600000).toISOString() });
});

test('switch credentials cannot authenticate protected or optional routes', async () => {
  session.type = 'switch';
  for (const headers of [{ Authorization: 'Bearer switch' }, { Cookie: 'tasktide_session=switch', host: 'localhost', origin: 'http://localhost' }]) {
    for (const [path, body] of [['/session'], ['/account-token', {}]]) {
      const res = await call(path, body, headers);
      assert.equal(res.statusCode, 403);
      assert.deepEqual(res.json, { error: 'Invalid token' });
    }
  }
});

test('admin routes check current rights and restore within 30 days', async t => {
  mockList(t);
  const admin = { username: 'ann', role: 'USER' };
  t.mock.method(User, 'findById', async () => admin);
  t.mock.method(User, 'findOne', async query => query.username.test('Bob') ? { username: 'Bob', _id: '2' } : null);
  for (const role of ['USER', 'ADMIN']) {
    session.role = role;
    for (const path of ['/admin/deleted-tasks', '/admin/restore'])
      assert.equal((await call(path, { username: 'bob', ids: ['x'] })).statusCode, 403);
  }
  t.after(() => { if (previous === undefined) delete process.env.ADMIN_USERNAMES; else process.env.ADMIN_USERNAMES = previous; });
  const previous = process.env.ADMIN_USERNAMES;
  process.env.ADMIN_USERNAMES = 'ann';
  docs.push(task('x', 29*1440, { userId: '2', description: 'private', type: 'ONCE', startTime: '22:00', timeZone: 'America/Vancouver' }), task('y', 31*1440, { userId: '2' }), task('x', 2));
  const { json } = await call('/admin/deleted-tasks', { username: ' bOB ' });
  assert.equal(json.total, 1);
  assert.equal(json.username, 'Bob');
  assert.deepEqual(Object.keys(json.tasks[0]).sort(), ['date','deletedAt','deletionId','id','title']);
  for (const ids of [[], [' '], [2], 'x', Array(201).fill('x')])
    assert.equal((await call('/admin/restore', { username: 'Bob', ids })).statusCode, 400);
  for (const path of ['/admin/deleted-tasks', '/admin/restore']) {
    assert.equal((await call(path, { username: 'c', ids: ['x'] })).statusCode, 404);
    assert.equal((await call(path, { username: [], ids: ['x'] })).statusCode, 400);
  }
  for (const restored of [1, 0])
    assert.deepEqual((await call('/admin/restore', { username: 'Bob', ids: ['x','y'] })).json, { restored });
  assert.equal(docs[0].restoredBy, 'ann');
  assert.ok(docs[1].deletedAt);
  assert.ok(docs[2].deletedAt);
});

test('the admin list counts rows beyond the newest thousand', async t => {
  mockList(t);
  t.mock.method(User, 'findById', async () => ({ role: 'ADMIN', username: 'admin' }));
  t.mock.method(User, 'findOne', async () => ({ _id: '1', username: 'ann' }));
  for (let i = 0; i <= 1000; i++) docs.push(task(String(i), i+1));
  const { json } = await call('/admin/deleted-tasks', { username: 'ann' });
  assert.equal(json.total, 1001);
  assert.equal(json.tasks.length, 1000);
  assert.equal(json.tasks[0].id, '0');
  assert.equal(json.tasks.at(-1).id, '999');
});

test('invalid admin restore input is rejected before resolving the target', async t => {
  t.mock.method(User, 'findById', async () => ({ role: 'ADMIN', username: 'admin' }));
  t.mock.method(User, 'findOne', async () => null);
  assert.equal((await call('/admin/restore', { username: 'missing', ids: [] })).statusCode, 400);
});

test('both restore routes accept long imported ids', async t => {
  const id = 'calendar-'.repeat(100);
  t.mock.method(User, 'findById', async id => ({ _id: id, role: 'ADMIN', username: 'ann' }));
  t.mock.method(User, 'findOne', async () => ({ _id: '2', username: 'bob' }));
  docs.push(task(id, 1), task(id, 1, { userId: '2' }));
  assert.deepEqual((await call('/tasks/restore', { id })).json, { restored: 1, tooLate: 0 });
  assert.deepEqual((await call('/admin/restore', { username: 'bob', ids: [id] })).json, { restored: 1 });
});

for (const [path, failing] of [
  ['/tasks/deleted', 'find'], ['/tasks/restore', 'updateMany'],
  ['/admin/deleted-tasks', 'findById'], ['/admin/restore', 'findOne'],
  ['/admin/deleted-tasks', 'find'], ['/admin/restore', 'updateMany'],
]) test(path + ' returns JSON when ' + failing + ' fails', async t => {
  const fail = () => { throw new Error('database unavailable'); };
  t.mock.method(User, 'findById', failing === 'findById' ? async (id, projection) => projection ? { _id: id, username: 'ann' } : fail() : async () => ({ role: 'ADMIN' }));
  t.mock.method(User, 'findOne', failing === 'findOne' ? fail : async () => ({ _id: '2' }));
  if (failing === 'find' || failing === 'updateMany') t.mock.method(Task, failing, fail);
  const body = path.startsWith('/admin') ? { username: 'bob', ids: ['x'] } : path.endsWith('/restore') ? { id: 'x' } : undefined;
  const res = await call(path, body);
  assert.equal(res.statusCode, 500);
  assert.equal(typeof res.json.error, 'string');
});

test('an unavailable expired count preserves a successful restore', async t => {
  docs.push(task('x', 1));
  t.mock.method(Task, 'countDocuments', async () => { throw new Error('count failed'); });
  const res = await call('/tasks/restore', { id: 'x' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json, { restored: 1, tooLate: 0 });
});

test('both admin routes reject NUL in a username before querying it', async t => {
  t.mock.method(User, 'findById', async () => ({ role: 'ADMIN' }));
  const lookup = t.mock.method(User, 'findOne', async () => { throw new Error('invalid regex'); });
  for (const path of ['/admin/deleted-tasks', '/admin/restore']) {
    const res = await call(path, { username: 'bo\0b', ids: ['x'] });
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json, { error: 'No such user' });
  }
  assert.equal(lookup.mock.callCount(), 0);
});

test('automatic removal gives the owner 30 days and never inflates the older count', async t => {
  mockList(t);
  docs.push(task('old', 29*1440, { automatic: true, deletionId: 'group' }),
    task('expired', 31*1440, { automatic: true }), task('manual', 61));
  const { json } = await call('/tasks/deleted');
  assert.equal(json.older, 1);
  assert.deepEqual(json.tasks.map(row => row.id), ['old']);
  assert.equal(json.tasks[0].automatic, true);
  assert.equal((await call('/tasks/restore', { deletionId: 'group' })).statusCode, 200);
  assert.equal(docs[0].automatic, undefined);
  assert.equal((await call('/tasks/restore', { id: 'expired' })).statusCode, 410);
});
