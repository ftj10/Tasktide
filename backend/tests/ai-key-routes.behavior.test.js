const test = require('node:test');
const assert = require('node:assert/strict');
const { inspect } = require('node:util');
const jwt = require('jsonwebtoken');
const { invokeApp } = require('./helpers/http');
const { key, parts } = require('./helpers/aiKey');
const User = require('../models/User');
const AiKey = require('../models/AiKey');
delete process.env.AI_KEY_SECRET;
let { app } = require('../server');
const path = '/user/ai-key';
const methods = ['GET', 'PUT', 'POST', 'DELETE'];
const account = encodeURIComponent('小Tom');
let logs, users, fetch;

function privateOutput(value) {
  const text = inspect(value, { depth: null, maxStringLength: null });
  for (const part of parts) assert.ok(!text.includes(part));
}

test.beforeEach(t => {
  logs = [];
  for (const method of ['log', 'warn', 'error', 'debug', 'info']) t.mock.method(console, method, (...args) => logs.push(args));
  users = new Map();
  User.findById.mock.mockImplementation(async id => users.get(id));
  fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: key } }, { status: 402 }));
});
test.afterEach(() => privateOutput(logs));

async function call(method, body, id = 'a', header = account, ip = id, token = true) {
  if (!users.has(id)) users.set(id, { _id: id, username: '小tom', sessionKey: 'session' });
  const headers = { 'x-forwarded-for': ip };
  if (token) headers.authorization = 'Bearer ' + jwt.sign({ userId: id, sessionKey: 'session' }, process.env.JWT_SECRET);
  if (header !== null) headers['x-tasktide-account'] = header;
  const response = await invokeApp(app, path + (method === 'POST' ? '/test' : ''), { method, headers, body });
  privateOutput(response);
  if (response.statusCode === 200 && method === 'GET') assert.equal(response.headers['cache-control'], 'no-store');
  return [response.statusCode, response.json];
}

test('malformed and oversized JSON never echoes any body or error details', async () => {
  for (const [method, url] of [['GET', path], ['PUT', path], ['DELETE', path], ['POST', path + '/test'],
    ['POST', '/tasks/batch'], ['POST', '/training-examples']]) {
    for (const [rawBody, status] of [['{"' + key + '":', 400], [JSON.stringify({ key, pad: 'x'.repeat(1050000) }), 413]]) {
      const response = await invokeApp(app, url, { method, rawBody });
      privateOutput(response);
      assert.equal(response.statusCode, status);
      assert.equal(response.text, '');
    }
  }
});

const changed = [409, { reason: 'changed' }];
test('auth and window account precede availability on a server without a secret', async () => {
  for (const method of methods) {
    assert.equal((await call(method, {}, 'a', account, 'a', false))[0], 401);
    for (const header of [null, '%aa', 'other']) assert.deepEqual(await call(method, {}, 'a', header), changed);
    assert.deepEqual(await call(method, {}), method === 'GET' ? [200, { available: false }] : [404, { reason: 'unavailable' }]);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

let rows;
function enable(t) {
  process.env.AI_KEY_SECRET = 'ab'.repeat(32);
  delete require.cache[require.resolve('../aiKeys')];
  delete require.cache[require.resolve('../server')];
  app = require('../server').app;
  rows = new Map();
  t.mock.method(AiKey, 'findOne', async ({ userId }) => rows.get(userId));
  t.mock.method(AiKey, 'updateOne', async ({ userId, revision }, { $set }, { upsert }) => {
    const old = rows.get(userId);
    if (!old && upsert) {
      rows.set(userId, $set);
      return { upsertedCount: 1 };
    }
    if (old && old.revision === revision) {
      rows.set(userId, $set);
      return { matchedCount: 1 };
    }
    if (upsert) throw Object.assign(new Error(key), { code: 11000 });
    return { matchedCount: 0 };
  });
  t.mock.method(AiKey, 'deleteOne', async ({ userId, revision }) => ({
    deletedCount: Number(rows.get(userId)?.revision === revision && rows.delete(userId)),
  }));
}
const save = { key, revision: null };
const ok = () => new Response('event: message_start\ndata: {"type":"message_start","message":{"content":[],"usage":{}}}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n');

test('save, inspect, test, replace and delete only the revision seen in this window', async t => {
  enable(t);
  const empty = [200, { available: true, key: null }];
  assert.deepEqual(await call('GET'), empty);
  const [status, result] = await call('PUT', { ...save, key: ' ' + key + '\n' });
  assert.equal(status, 200);
  const { revision, savedAt } = result.key;
  assert.ok(revision && Date.parse(savedAt));
  const info = { company: 'claude', last4: '1234', usable: true, revision, savedAt };
  assert.deepEqual(result, { key: info, reason: 'no_credit' });
  privateOutput(rows);
  assert.deepEqual(await call('GET'), [200, { available: true, key: info }]);
  assert.deepEqual(await call('GET', undefined, 'b'), empty);
  fetch.mock.mockImplementation(async () => Response.json({ error: { message: key } }, { status: 401 }));
  assert.deepEqual(await call('POST', { revision }), [200, { reason: 'wrong_key' }]);
  assert.deepEqual(await call('PUT', { key, revision }), [422, { reason: 'wrong_key' }]);
  assert.equal(rows.get('a').revision, revision);
  fetch.mock.mockImplementation(ok);
  const [code, next] = await call('PUT', { key: key.replace('middle', 'different'), revision });
  assert.equal(code, 200);
  assert.equal(next.reason, null);
  assert.notEqual(next.key.revision, revision);
  for (const method of ['PUT', 'DELETE', 'POST']) {
    for (const stale of [revision, undefined, null]) assert.deepEqual(await call(method, { key, revision: stale }), changed);
  }
  assert.equal(fetch.mock.callCount(), 4);
  assert.deepEqual(await call('POST', { revision: next.key.revision }), [200, { reason: null }]);
  assert.deepEqual(await call('DELETE', { revision: next.key.revision }), [200, { key: null }]);
  assert.deepEqual(await call('GET'), empty);
});

test('malformed and admin keys never leave the server', async t => {
  enable(t);
  for (const value of [null, {}, key.slice(0, 19), 'x' + key, key + '中', key + ' x', key + '\x7Fx', key.padEnd(301, 'x')]) {
    assert.deepEqual(await call('PUT', { ...save, key: value }), [422, { reason: 'format' }]);
  }
  assert.deepEqual(await call('PUT', { ...save, key: ['sk', 'ant', 'admin', key].join('-') }), [422, { reason: 'admin' }]);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(rows.size, 0);
});

test('damaged keys can be replaced or deleted but never tested', async t => {
  enable(t);
  let revision = null;
  for (let n = 0; n < 2; n++) {
    revision = (await call('PUT', { key, revision }))[1].key.revision;
    rows.get('a').tag = 'broken';
    assert.equal((await call('GET'))[1].key.usable, false);
    assert.deepEqual(await call('POST', { revision }), [422, { reason: 'enter_again' }]);
  }
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(await call('DELETE', { revision }), [200, { key: null }]);
});

test('password change, deletion or a concurrent revision stops a pending save', async t => {
  enable(t);
  for (const id of ['password', 'deleted', 'inserted', 'replaced']) {
    const body = { ...save };
    if (id === 'replaced') {
      fetch.mock.mockImplementation(ok);
      body.revision = (await call('PUT', save, id))[1].key.revision;
    }
    fetch.mock.mockImplementation(async () => {
      if (id === 'password') users.get(id).sessionKey = 'new';
      else if (id === 'deleted') users.delete(id);
      else rows.set(id, { revision: 'other' });
      return ok();
    });
    assert.deepEqual(await call('PUT', body, id), changed);
    assert.ok(!rows.get(id)?.encrypted);
  }
});

test('delete queues behind a pending replacement and cannot delete its new revision', async t => {
  enable(t);
  const { revision } = (await call('PUT', save))[1].key;
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  fetch.mock.mockImplementation(() => { started.resolve(); return finish.promise; });
  const saving = call('PUT', { key, revision });
  await started.promise;
  const deleting = call('DELETE', { revision });
  await new Promise(resolve => setImmediate(resolve));
  finish.resolve(ok());
  assert.equal((await saving)[0], 200);
  assert.deepEqual(await deleting, changed);
  assert.notEqual(rows.get('a').revision, revision);
});

test('database failures never expose errors and release the account', async t => {
  enable(t);
  const fail = async () => { throw new Error(key); };
  for (const method of methods) {
    AiKey.findOne.mock.mockImplementationOnce(fail);
    assert.deepEqual(await call(method, save), [503, null]);
  }
  AiKey.updateOne.mock.mockImplementationOnce(fail);
  assert.deepEqual(await call('PUT', save), [503, null]);
  const { revision } = (await call('PUT', save))[1].key;
  AiKey.deleteOne.mock.mockImplementationOnce(fail);
  assert.deepEqual(await call('DELETE', { revision }), [503, null]);
  assert.deepEqual(await call('POST', { revision }), [200, { reason: 'no_credit' }]);
});

test('account place is taken before lookup and released after rejected checks', async t => {
  enable(t);
  const waiting = Promise.withResolvers();
  AiKey.findOne.mock.mockImplementationOnce(() => waiting.promise);
  const first = call('PUT', save);
  const second = call('PUT', save);
  const third = call('POST', { revision: null });
  await new Promise(resolve => setImmediate(resolve));
  waiting.resolve(null);
  assert.deepEqual(await second, [429, { reason: 'running' }]);
  assert.deepEqual(await third, [429, { reason: 'running' }]);
  assert.equal((await first)[0], 200);
  assert.equal(fetch.mock.callCount(), 1);
});

test('twenty simultaneous streams, then busy until failures free all places', async t => {
  enable(t);
  const finish = Promise.withResolvers();
  fetch.mock.mockImplementation(async () => { await finish.promise; throw new Error(key); });
  const calls = Array.from({ length: 21 }, (_, i) => call('PUT', save, String(i)));
  await new Promise(resolve => setImmediate(resolve));
  finish.resolve();
  const results = await Promise.all(calls);
  assert.equal(fetch.mock.callCount(), 20);
  assert.deepEqual(results[20], [429, { reason: 'busy' }]);
  fetch.mock.mockImplementation(ok);
  for (let i = 0; i <= 20; i++) assert.equal((await call('PUT', save, String(i)))[0], 200);
});

test('rolling account and address counts combine saves and tests, ignoring invalid attempts', async t => {
  enable(t);
  const now = Date.now();
  for (let i = 0; i < 11; i++) {
    assert.equal((await call('PUT', { ...save, key: 'invalid' }))[0], 422);
    assert.deepEqual(await call('PUT', { key }), changed);
  }
  const { revision } = (await call('PUT', save))[1].key;
  for (let n = 1; n < 10; n++) assert.equal((await call('POST', { revision }, 'a', account, 'addr' + n))[0], 200);
  const often = [429, { reason: 'often' }];
  assert.deepEqual(await call('POST', { revision }, 'a', account, 'fresh'), often);
  for (let n = 0; n < 10; n++) assert.equal((await call('PUT', save, 'b' + n, account, 'shared'))[0], 200);
  assert.deepEqual(await call('PUT', save, 'new', account, 'shared'), often);
  assert.equal(fetch.mock.callCount(), 20);
  t.mock.method(Date, 'now', () => now + 3601000);
  assert.equal((await call('POST', { revision }, 'a', account, 'shared'))[0], 200);
});

test('a stalled stream is closed after thirty seconds and frees its place', async t => {
  enable(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let aborted = false;
  fetch.mock.mockImplementation(async (_, { signal }) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('event: ping\ndata: {"type":"ping"}\n\n'));
      signal.addEventListener('abort', () => { aborted = true; controller.error(signal.reason); });
    },
  })));
  const pending = call('PUT', save);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(29999);
  assert.equal(aborted, false);
  t.mock.timers.tick(1);
  assert.equal(aborted, true);
  assert.deepEqual(await pending, [422, { reason: 'no_answer' }]);
  fetch.mock.mockImplementation(ok);
  assert.equal((await call('PUT', save))[0], 200);
});

test('disconnecting a window cancels its check and releases the account', async t => {
  enable(t);
  users.set('a', { _id: 'a', username: '小tom', sessionKey: 'session' });
  let connection;
  const headers = {
    authorization: 'Bearer ' + jwt.sign({ userId: 'a', sessionKey: 'session' }, process.env.JWT_SECRET),
    'x-tasktide-account': account,
  };
  let aborted = false;
  fetch.mock.mockImplementation(async (_, { signal }) => {
    connection.emit('close');
    aborted = signal.aborted;
    return ok();
  });
  const result = await invokeApp(app, path, { method: 'PUT', body: save, headers, onResponse: res => { connection = res; } });
  privateOutput(result);
  assert.ok(aborted);
  assert.equal(rows.size, 0);
  fetch.mock.mockImplementation(ok);
  assert.equal((await call('PUT', save))[0], 200);
});

test('boundaries, stored credential and authenticated owner are enforced for each request', async t => {
  enable(t);
  let revision = null;
  for (const value of [key.slice(0, 20), key.padEnd(300, '!')]) {
    const [code, response] = await call('PUT', { key: value, revision });
    assert.equal(code, 200);
    revision = response.key.revision;
    assert.deepEqual(await call('POST', { revision, key: 'wrong' }), [200, { reason: 'no_credit' }]);
    assert.equal(new Headers(fetch.mock.calls.at(-1).arguments[1].headers).get('authorization'), 'Bearer ' + value);
  }
  for (const method of methods) {
    for (const header of [null, '%xx', 'different']) assert.deepEqual(await call(method, { revision, key }, 'a', header), changed);
    users.get('a').sessionKey = 'expired';
    assert.equal((await call(method, { revision, key }))[0], 403);
    users.get('a').sessionKey = 'session';
  }
  assert.equal(rows.get('a').revision, revision);
  assert.equal(fetch.mock.callCount(), 4);
});
