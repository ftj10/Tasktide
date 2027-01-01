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
test.afterEach(() => {
  privateOutput(logs);
  const output = inspect(logs, { depth: null, maxStringLength: null });
  assert.ok(!output.includes(prompt) && !output.includes(text));
});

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

test('only POST ask bypasses the ordinary, training and batch JSON limits', async () => {
  for (const [method, url, limit] of [['PUT', '/ai/ask', 100], ['POST', '/ai/ask/extra', 100],
    ['POST', '/training-examples', 256], ['POST', '/tasks/batch', 1024]]) {
    const rawBody = '{}'.padEnd(limit * 1024);
    assert.notEqual((await invokeApp(app, url, { method, rawBody })).statusCode, 413);
    assert.equal((await invokeApp(app, url, { method, rawBody: rawBody + ' ' })).statusCode, 413);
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

test('ask checks access before reading and running after reading', async t => {
  const onRead = t.mock.fn();
  const rawBody = 'x'.repeat(2100000);
  for (const [headers, status] of [[{ authorization: '' }, 401], [{ origin: 'https://foreign.example' }, 403],
    [{ 'x-tasktide-account': 'bob' }, 409], [{}, 404]]) {
    assert.equal((await ask(null, { headers, rawBody, onRead }))[0], status);
  }
  assert.equal(onRead.mock.callCount(), 0);
  const body = prepare(t);
  const wait = Promise.withResolvers();
  fetch.mock.mockImplementationOnce(() => wait.promise);
  const first = ask(body);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await ask(body, { onRead }), [429, { reason: 'running' }]);
  wait.resolve(stream());
  assert.deepEqual(await first, success);
  assert.equal(onRead.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 1);
});

for (const gzip of [false, true]) {
  test(`ask stays available during a ${gzip ? 'cut-off gzip' : 'stalled'} upload`, async t => {
    const body = prepare(t);
    const upload = new (require('node:stream').PassThrough)();
    const headers = gzip ? { 'content-encoding': 'gzip' } : {};
    upload.write(gzip ? require('node:zlib').gzipSync('{}').subarray(0, 5) : '{');
    void ask(body, { stream: upload, headers });
    await new Promise(resolve => setImmediate(resolve));
    if (gzip) upload.destroy();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(await ask(body), success);
    upload.destroy();
  });
}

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
  assert.deepEqual(await ask({ prompt }, {}, 'extra'), [429, { reason: 'busy' }]);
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

const prompt = 'private request';
const text = 'private reply';
const success = [200, { text }];
function stream(answer = text, stop_reason = 'end_turn') {
  const message = { content: [{ type: 'text', text: answer }], stop_reason, usage: {} };
  return new Response([{ type: 'message_start', message }, { type: 'message_stop' }]
    .map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
}
function prepare(t, id = 'a') {
  enable(t);
  fetch.mock.mockImplementation(() => stream());
  const entry = require('../aiKeys').seal(id, key);
  rows.set(id, entry);
  return { prompt, revision: entry.revision };
}
async function ask(body, options = {}, id = 'a') {
  users.set(id, { _id: id, username: '小tom', sessionKey: 'session' });
  const headers = { authorization: 'Bearer ' + jwt.sign({ userId: id, sessionKey: 'session' }, process.env.JWT_SECRET),
    'x-tasktide-account': account, ...options.headers };
  const result = await invokeApp(app, '/ai/ask', { method: 'POST', body, ...options, headers });
  if (![401, 403].includes(result.statusCode) && !result.json?.error) assert.equal(result.headers['cache-control'], 'no-store');
  return [result.statusCode, result.json];
}

test('chat accepts alternating text only and caches the conversation', async t => {
  const { revision } = prepare(t);
  const user = { role: 'user', content: 'Dinner' };
  const reply = { role: 'assistant', content: 'Which one?' };
  const messages = [user, reply, { ...user, content: 'Friday' }];
  for (const bad of [null, [], [null], [reply], [user, user, user], [user, reply], [{ ...user, content: ' ' }],
    [{ ...user, thinking: 'hidden' }], [{ ...user, role: 'system' }], Array.from({ length: 61 }, (_, i) => i % 2 ? reply : user)]) {
    assert.deepEqual(await ask({ revision, messages: bad }), [400, null]);
  }
  assert.deepEqual(await ask({ revision, messages, prompt }), [400, null]);
  assert.deepEqual(await ask({ revision, messages: [user, reply, { ...user, content: '字'.repeat(400000) }] }), [422, { reason: 'too_long' }]);
  assert.deepEqual(await ask({ revision, messages }), success);
  assert.equal(fetch.mock.callCount(), 1);
  const sent = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  assert.deepEqual(sent.messages, messages);
  assert.deepEqual(sent.cache_control, { type: 'ephemeral' });
});

test('ask validates damaged JSON, exact byte and prompt limits and sends all Chinese characters', async t => {
  const body = prepare(t);
  for (const value of [undefined, 3, {}, '  \n']) assert.deepEqual(await ask({ ...body, prompt: value }), [400, null]);
  assert.deepEqual(await ask(null, { rawBody: '{"' + key + '":' }), [400, null]);
  const rawBody = JSON.stringify(body).padEnd(2 ** 21);
  assert.deepEqual(await ask(null, { rawBody: rawBody + ' ' }), [422, { reason: 'too_long' }]);
  assert.deepEqual(await ask(null, { rawBody }), success);
  const chinese = '字'.repeat(400000);
  assert.deepEqual(await ask({ ...body, prompt: chinese + '字' }), [422, { reason: 'too_long' }]);
  assert.deepEqual(await ask({ ...body, prompt: chinese }), success);
  assert.equal(fetch.mock.callCount(), 2);
  const sent = JSON.parse(fetch.mock.calls[1].arguments[1].body);
  assert.equal(sent.messages[0].content, chinese);
  assert.equal(sent.max_tokens, 32000);
});

test('ask checks current revision even for identical suffix, deleted or damaged keys and releases after database failure', async t => {
  const body = prepare(t);
  AiKey.findOne.mock.mockImplementationOnce(() => { throw new Error(key); });
  User.findById.mock.mockImplementationOnce(() => { throw new Error(key); });
  assert.deepEqual(await ask(body), [503, { error: 'Unable to check session' }]);
  assert.deepEqual(await ask(body), [503, null]);
  assert.deepEqual(await ask(body), success);
  for (const replacement of [key.replace('middle', 'another'), key + 'x']) {
    const entry = require('../aiKeys').seal('a', replacement);
    rows.set('a', entry);
    assert.deepEqual(await ask(body), changed);
    body.revision = entry.revision;
    assert.deepEqual(await ask(body), success);
    assert.equal(new Headers(fetch.mock.calls.at(-1).arguments[1].headers).get('authorization'), 'Bearer ' + replacement);
    entry.tag = 'broken';
    assert.deepEqual(await ask(body), [422, { reason: 'enter_again' }]);
  }
  rows.clear();
  assert.deepEqual(await ask(body), changed);
  assert.deepEqual(await ask({ prompt, revision: null }), changed);
  assert.equal(fetch.mock.callCount(), 3);
});

test('ask returns only safe reasons without retries or logs', async t => {
  const body = prepare(t);
  for (const [status, reason] of [[401, 'wrong_key'], [402, 'no_credit'], [403, 'no_model'], [413, 'too_long'],
    [529, 'busy'], [400, 'workspace'], [418, 'no_answer']]) {
    fetch.mock.mockImplementationOnce(() => Response.json({ error: { message: 'This API key is not scoped to a workspace' + key + prompt + text } }, { status }));
    assert.deepEqual(await ask(body), [422, { reason }]);
  }
  for (const [response, reason] of [[stream(''), 'unreadable'], [stream(text, 'refusal'), 'declined'], [stream(text, 'max_tokens'), 'too_long']]) {
    fetch.mock.mockImplementationOnce(() => response);
    assert.deepEqual(await ask(body), [422, { reason }]);
  }
  assert.deepEqual(await ask(body), success);
  assert.equal(fetch.mock.callCount(), 11);
});

test('rolling hour and day limits count only sent requests and expire per account', async t => {
  const body = prepare(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const often = [429, { reason: 'often' }];
  for (const count of [40, 40, 20]) {
    for (let i = 0; i < count; i++) assert.deepEqual(await ask(body), success);
    now += 3599999;
    assert.deepEqual(await ask(body), often);
    now++;
  }
  assert.deepEqual(await ask(body), often);
  const other = require('../aiKeys').seal('b', key);
  rows.set('b', other);
  assert.deepEqual(await ask({ prompt, revision: other.revision }, {}, 'b'), success);
  now += 21 * 3600000;
  assert.deepEqual(await ask(body), success);
  assert.equal(fetch.mock.callCount(), 102);
});

test('session changed during upload sends nothing and leaves all asks available', async t => {
  const body = prepare(t);
  const onRead = () => { users.get('a').sessionKey = 'expired'; };
  assert.deepEqual(await ask(body, { onRead }), changed);
  assert.equal(fetch.mock.callCount(), 0);
  for (let n = 0; n < 40; n++) assert.deepEqual(await ask(body), success);
});

test('disconnect before send costs nothing, during streaming aborts, and timeout is two minutes', async t => {
  const body = prepare(t);
  let connection;
  const onResponse = res => { connection = res; };
  AiKey.findOne.mock.mockImplementationOnce(() => { connection.emit('close'); return rows.get('a'); });
  void ask(body, { onResponse });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetch.mock.callCount(), 0);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const disconnected of [true, false]) {
    let aborted = false;
    fetch.mock.mockImplementationOnce(async (_, { signal }) => new Response(new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => { aborted = true; controller.error(signal.reason); });
      },
    })));
    const pending = ask(body, { onResponse });
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(119999);
    assert.equal(aborted, false);
    if (disconnected) connection.emit('close');
    else t.mock.timers.tick(1);
    assert.equal(aborted, true);
    assert.deepEqual(await pending, [422, { reason: 'no_answer' }]);
  }
  for (let n = 0; n < 38; n++) assert.deepEqual(await ask(body), success);
  assert.deepEqual(await ask(body), [429, { reason: 'often' }]);
});
