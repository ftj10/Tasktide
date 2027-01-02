const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const sift = require('sift');
const User = require('../models/User');
const { app } = require('../server');
const { invokeApp, applyLink } = require('./helpers/http');

const sign = (user, type) => jwt.sign({
  userId: user._id, username: user.username, role: user.role, sessionKey: user.sessionKey, type,
}, process.env.JWT_SECRET);
const bearer = token => ({ authorization: 'Bearer ' + token });
const cookie = token => ({ host: 'api.test', origin: 'http://api.test', cookie: 'tasktide_session=' + token });
const call = (path, headers, body, method = body ? 'POST' : 'GET') =>
  invokeApp(app, path, { method, headers, body });
const switchTo = (username, switchToken) => call('/account-switch', {}, { username, switchToken });

test('legacy tokens use the current identity, role and key for both kinds of session', async t => {
  const user = { _id: '1', username: 'tom', role: 'ADMIN' };
  const token = sign(user);
  const target = sign(user, 'switch');
  let found = user;
  t.mock.method(User, 'findById', async (id, projection) => {
    assert.equal(id, '1');
    assert.equal(projection, '_id username role sessionKey');
    return found;
  });
  const session = () => call('/session', bearer(token));
  assert.equal((await session()).json.role, 'ADMIN');
  assert.equal((await switchTo('Tom', target)).statusCode, 200);
  user.role = 'USER';
  user.username = 'tom2';
  assert.deepEqual((await session()).json, { username: 'tom2', role: 'USER' });
  process.env.ADMIN_USERNAMES = 'Tom2';
  assert.equal((await session()).json.role, 'ADMIN');
  delete process.env.ADMIN_USERNAMES;
  assert.equal((await call('/session', cookie(target))).statusCode, 403);
  assert.equal((await switchTo('tom', token)).statusCode, 401);
  user.username = 'tom';
  user.sessionKey = 'next';
  for (found of [user, null]) {
    assert.equal((await session()).statusCode, 403);
    assert.equal((await call('/account-token', cookie(token), {})).statusCode, 403);
    assert.equal((await switchTo('tom', target)).statusCode, 401);
  }
});

test('lookup failures are retryable on all authentication paths', async t => {
  const user = { _id: '1', username: 'tom' };
  const token = sign(user);
  t.mock.method(User, 'findById', async () => { throw Error(); });
  for (const result of await Promise.all([
    call('/session', cookie(token)), call('/session', bearer(token)),
    call('/account-token', bearer(token), {}), switchTo('tom', sign(user, 'switch')),
  ])) {
    assert.equal(result.statusCode, 503);
    assert.ok(result.json.error);
  }
});

test('CORS allows same origin and configured origins only', async () => {
  const read = origin => call('/session', { host: 'api.test', origin });
  for (const configured of ['', 'https://app.test']) {
    process.env.CORS_ORIGIN = configured;
    assert.equal((await read('https://foreign.test')).headers['access-control-allow-origin'], undefined);
    assert.equal((await read('http://api.test')).headers['access-control-allow-origin'], 'http://api.test');
    assert.equal((await read('https://app.test')).headers['access-control-allow-origin'], configured || undefined);
    assert.equal((await call('/session')).statusCode, 401);
  }
});

const password = 'password1';
const hash = bcrypt.hashSync(password, 4);
const change = (token, endpoint) => call('/user/password', bearer(token),
  { currentPassword: password, newPassword: 'password2', endpoint }, 'PUT');
const reset = () => call('/auth/reset-password', {}, { email: 'tom@test', token: password, newPassword: 'password3' });

function accounts(t) {
  const users = ['tom', 'sam', 'carol'].map(username => ({
    _id: username + '-id', username, email: username + '@test', role: 'USER', password: hash,
    passwordResetToken: hash, passwordResetExpiry: new Date(Date.now() + 60000),
    savedAccounts: [], pushSubscriptions: [{ endpoint: 'one' }, { endpoint: 'two' }],
  }));
  t.mock.method(User, 'findById', async id => structuredClone(users.find(u => u._id === id)));
  t.mock.method(User, 'findOne', async query => structuredClone(users.find(sift(query))));
  t.mock.method(User, 'updateOne', async (filter, update) => {
    const user = users.find(sift(filter));
    if (!user) return { matchedCount: 0 };
    Object.assign(user, update.$set);
    if (update.$pull) user.pushSubscriptions = user.pushSubscriptions.filter(row => !sift(update.$pull.pushSubscriptions)(row));
    if (update.$push) user.pushSubscriptions.push(update.$push.pushSubscriptions);
    return { matchedCount: 1 };
  });
  t.mock.method(User, 'updateMany', async (filter, { $pull }) => {
    for (const user of users.filter(sift(filter))) {
      user.savedAccounts = user.savedAccounts.filter(entry => !sift($pull.savedAccounts)(entry));
    }
  });
  return users;
}

for (const byEmail of [false, true]) test('only one simultaneous password write succeeds, email reset = ' + byEmail, async t => {
  const [tom, sam] = accounts(t);
  const token = sign(tom);
  const oldSwitch = sign(tom, 'switch');
  tom.savedAccounts.push({ username: 'sam', switchToken: sign(sam, 'switch') });
  sam.savedAccounts.push({ username: 'TOM', switchToken: oldSwitch });
  assert.equal((await call('/session', cookie(token))).statusCode, 200);
  const run = byEmail ? reset : () => change(token, 'two');
  const results = await Promise.all([run(), run()]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, byEmail ? 400 : 409]);
  const result = results.find(r => r.statusCode === 200);
  assert.ok(tom.sessionKey);
  assert.ok(await bcrypt.compare(byEmail ? 'password3' : 'password2', tom.password));
  assert.deepEqual(tom.savedAccounts, []);
  assert.deepEqual(sam.savedAccounts, []);
  assert.deepEqual(tom.pushSubscriptions, byEmail ? [] : [{ endpoint: 'two' }]);
  assert.equal(tom.passwordResetToken, null);
  assert.equal(tom.passwordResetExpiry, null);
  assert.equal((await reset()).statusCode, 400);
  assert.equal((await call('/session', bearer(token))).statusCode, 403);
  assert.equal((await switchTo('tom', oldSwitch)).statusCode, 401);
  if (byEmail) {
    assert.equal(result.headers['set-cookie'], undefined);
    assert.equal(result.json.switchToken, undefined);
  } else {
    for (const response of [result, await call('/login', {}, { username: 'tom', password: 'password2' })]) {
      const switched = await switchTo('tom', response.json.switchToken);
      assert.equal(switched.statusCode, 200);
      for (const r of [response, switched]) {
        assert.equal((await call('/session', { cookie: String(r.headers['set-cookie']) })).statusCode, 200);
      }
    }
  }
});

for (const endpoint of ['one', 'new']) test('device registration during password change: ' + endpoint, async t => {
  const [tom] = accounts(t);
  const token = sign(tom);
  const write = User.updateOne;
  t.mock.method(User, 'updateOne', async (filter, update) => {
    if (update.$push) assert.equal((await change(token, 'one')).statusCode, 200);
    return write(filter, update);
  });
  const result = await call('/notifications/subscriptions', bearer(token), {
    endpoint, keys: { auth: 'auth', p256dh: 'key' },
  });
  assert.equal(result.statusCode, 404);
  assert.deepEqual(tom.pushSubscriptions, [{ endpoint: 'one' }]);
});

for (const index of [0, 1, 2]) for (const when of ['before', 'during', 'after']) {
  for (const fail of [false, true]) test('password change ' + when + ' linking account ' + index + ', cleanup fails = ' + fail, async t => {
    const users = accounts(t);
    const [tom, sam, carol] = users;
    const token = sign(tom);
    const changed = users[index];
    sam.savedAccounts.push({ username: 'Carol', switchToken: sign(carol, 'switch') });
    carol.savedAccounts.push({ username: 'Sam', switchToken: sign(sam, 'switch') });
    const rotate = async () => {
      const result = await change(sign(changed));
      assert.equal(result.statusCode, 200);
    };
    if (fail) User.updateMany.mock.mockImplementation(async () => { throw Error(); });
    const write = User.updateOne;
    let rotated = false;
    t.mock.method(User, 'updateOne', async (filter, update) => {
      if (!Array.isArray(update)) return write(filter, update);
      if (when === 'during' && !rotated) {
        rotated = true;
        await rotate();
      }
      const owner = users.find(sift(filter));
      if (!owner) return { matchedCount: 0 };
      applyLink(owner, update);
      return { matchedCount: 1 };
    });
    if (when === 'before') await rotate();
    const result = await call('/account-token', bearer(token), { username: 'sam', password });
    if (when === 'after') {
      assert.equal(result.statusCode, 200);
      assert.deepEqual(tom.savedAccounts.map(a => a.username), ['sam', 'carol']);
      assert.equal((await switchTo('carol', result.json.newConnections[0].switchToken)).statusCode, 200);
      await rotate();
    }
    if (when === 'during') assert.ok(rotated);
    if (when === 'before') {
      assert.equal(result.statusCode, [403, 400, 200][index]);
      if (index === 2) assert.deepEqual(result.json.newConnections, []);
    }
    assert.deepEqual(changed.savedAccounts, []);
    for (const owner of users) for (const entry of owner.savedAccounts) {
      if (entry.username.toLowerCase() === changed.username)
        assert.equal((await switchTo(entry.username, entry.switchToken)).statusCode, 401);
    }
  });
}

test('separate user objects share a single training write queue', async t => {
  const Training = require('../models/TrainingExample');
  const id = new User()._id;
  const token = sign({ _id: id, username: 'tom' });
  t.mock.method(User, 'findById', async () => ({ _id: new id.constructor(String(id)), username: 'tom' }));
  const order = [];
  t.mock.method(Training, 'deleteMany', async ({ userId }) => {
    assert.equal(userId, String(id));
    order.push('start');
    await new Promise(resolve => setImmediate(resolve));
    order.push('end');
  });
  const remove = () => call('/training-examples', bearer(token), undefined, 'DELETE');
  await Promise.all([remove(), remove()]);
  assert.deepEqual(order, ['start', 'end', 'start', 'end']);
});

test('no switch token is handed back when the owner changes password during the last write', async t => {
  const [tom] = accounts(t);
  const write = User.updateOne;
  t.mock.method(User, 'updateOne', async (filter, update) => {
    if (!Array.isArray(update)) return write(filter, update);
    if (filter._id === 'sam-id') assert.equal((await change(sign(tom))).statusCode, 200);
    return { matchedCount: 1 };
  });
  const result = await call('/account-token', bearer(sign(tom)), { username: 'sam', password });
  assert.equal(result.statusCode, 409);
  assert.equal(result.json.switchToken, undefined);
});

test('connection lookup failures are retryable', async t => {
  const [tom, sam, carol] = accounts(t);
  sam.savedAccounts.push({ username: 'carol', switchToken: sign(carol, 'switch') });
  const read = User.findById;
  t.mock.method(User, 'findById', async id => {
    if (id === carol._id) throw Error();
    return read(id);
  });
  const result = await call('/account-token', bearer(sign(tom)), { username: 'sam', password });
  assert.equal(result.statusCode, 503);
  assert.ok(result.json.error);
});

test('ignores invalid connections and preserves concurrent entries while refreshing a full list', async t => {
  const [tom, sam, carol] = accounts(t);
  sam.sessionKey = 'current';
  tom.savedAccounts = Array.from({ length: 10 }, (_, i) => ({ username: 'user' + i, switchToken: 'old' }));
  tom.savedAccounts[5].username = 'SAM';
  sam.savedAccounts = ['invalid', sign(carol), sign(sam, 'switch'),
    jwt.sign({ userId: carol._id, username: carol.username, type: 'switch' }, process.env.JWT_SECRET, { expiresIn: -1 }),
  ].map(switchToken => ({ username: 'carol', switchToken }));
  t.mock.method(User, 'updateOne', async (filter, update) => {
    const owner = [tom, sam, carol].find(sift(filter));
    if (owner === tom) tom.savedAccounts.unshift({ username: 'recent', switchToken: 'other' });
    applyLink(owner, update);
    return { matchedCount: 1 };
  });
  const response = await call('/account-token', bearer(sign(tom)), { username: 'sam', password });
  assert.deepEqual(response.json.newConnections, []);
  assert.deepEqual(tom.savedAccounts.map(a => a.username),
    ['sam', 'recent', 'user0', 'user1', 'user2', 'user3', 'user4', 'user6', 'user7', 'user8']);
  assert.equal((await switchTo('sam', response.json.switchToken)).statusCode, 200);
  assert.equal((await switchTo('tom', sam.savedAccounts[0].switchToken)).statusCode, 200);
});

for (const field of ['password', 'sessionKey', 'passwordResetToken']) {
  test('reset cannot overwrite a concurrent change to ' + field, async t => {
    const [tom] = accounts(t);
    tom.sessionKey = 'current';
    const write = User.updateOne;
    t.mock.method(User, 'updateOne', async (filter, update) => {
      tom[field] = 'replaced';
      return write(filter, update);
    });
    const before = structuredClone(tom);
    assert.equal((await reset()).statusCode, 400);
    assert.deepEqual(tom, { ...before, [field]: 'replaced' });
  });
}

test('no answer may be kept by the browser, so nothing can be read from its cache after a sign-out', async () => {
  const user = { _id: '1', username: 'tom', role: 'USER' };
  const answers = [
    await call('/session', bearer(sign(user))),
    await call('/session', {}),
    await call('/tasks', {}),
    await call('/ping', {}),
    await call('/logout', { host: 'api.test', origin: 'http://api.test' }, undefined, 'POST'),
    await call('/no-such-route', {}),
    await call('/logout', { host: 'api.test', origin: 'http://evil.test' }, undefined, 'POST'),
    await call('/tasks', { host: 'api.test', origin: 'http://api.test', 'access-control-request-method': 'GET' }, undefined, 'OPTIONS'),
  ];
  assert.deepEqual(answers.map(answer => answer.statusCode), [200, 401, 401, 200, 200, 404, 403, 204]);
  for (const answer of answers) assert.equal(answer.headers['cache-control'], 'no-store');
});
