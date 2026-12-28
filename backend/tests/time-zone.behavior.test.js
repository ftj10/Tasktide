const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { app } = require('../server');
const { invokeApp } = require('./helpers/http');

test('private repeat preference remembers the first canonical zone atomically across toggles', async t => {
  const user = new User().toObject();
  assert.equal(user.repeatTimes, undefined);
  assert.equal(user.repeatTimeZone, undefined);
  t.mock.method(jwt, 'verify', (_, __, callback) => callback(null, { userId: 'a' }));
  t.mock.method(User, 'findOne', async query => query._id === 'a' && user);
  t.mock.method(User, 'findOneAndUpdate', async (query, update, options) => {
    assert.deepEqual(query, { _id: 'a' });
    assert.equal(options.returnDocument, 'after');
    assert.equal(options.updatePipeline, true);
    const { repeatTimes, repeatTimeZone } = update[0].$set;
    user.repeatTimes = repeatTimes;
    if (repeatTimeZone) {
      assert.equal(repeatTimes, 'follow');
      assert.equal(repeatTimeZone.$ifNull[0], '$repeatTimeZone');
      user.repeatTimeZone ??= repeatTimeZone.$ifNull[1];
    }
    return user;
  });
  const call = (method, body, headers = { Authorization: 'Bearer token' }) =>
    invokeApp(app, '/user/time-zone', { method, body, headers });
  for (const method of ['GET', 'PUT']) assert.equal((await call(method, {}, {})).statusCode, 401);
  assert.deepEqual((await call('GET')).json, { repeatTimes: 'keep', repeatTimeZone: null });
  for (const body of [{}, { repeatTimes: 'keep', timeZone: 'Bad' }, { repeatTimes: 'x', timeZone: 'UTC' }])
    assert.equal((await call('PUT', body)).statusCode, 400);
  for (const [repeatTimes, timeZone] of [['keep','UTC'], ['follow','america/toronto'], ['keep','UTC'], ['follow','UTC']]) {
    const result = await call('PUT', { repeatTimes, timeZone, userId: 'b' });
    assert.deepEqual(result.json, { repeatTimes, repeatTimeZone: user.repeatTimeZone ?? null });
    assert.deepEqual((await call('GET')).json, result.json);
  }
  assert.equal(user.repeatTimeZone, 'America/Toronto');
});

test('start reminders belong to the signed-in user', async t => {
  const user = {};
  const headers = { Authorization: 'Bearer token' };
  t.mock.method(jwt, 'verify', (_, __, callback) => callback(null, { userId: 'a' }));
  t.mock.method(User, 'findOne', async () => user);
  t.mock.method(User, 'updateOne', async (query, { $set }) => {
    assert.deepEqual(query, { _id: 'a' });
    Object.assign(user, $set);
    return { matchedCount: 1 };
  });
  const save = (notifyBefore, auth = headers) => invokeApp(app, '/user/notifications', {
    method: 'PUT', headers: auth, body: { notifyBefore, userId: 'b' },
  });
  assert.equal((await save(0, {})).statusCode, 401);
  assert.equal((await invokeApp(app, '/user/notifications')).statusCode, 401);
  assert.deepEqual((await invokeApp(app, '/user/notifications', { headers })).json, { notifyBefore: 15 });
  for (const bad of [undefined, null, '15', false, 0.5, -2, 1441]) assert.equal((await save(bad)).statusCode, 400);
  for (const notifyBefore of [-1, 0, 17, 1440]) {
    assert.deepEqual((await save(notifyBefore)).json, { notifyBefore });
    assert.equal((await invokeApp(app, '/user/notifications', { headers })).json.notifyBefore, notifyBefore);
  }
});

test('task and day store zero, and a day losing its time loses its reminder', () => {
  const Task = require('../models/Task');
  const { normalizeTaskWritePayload } = require('../server');
  const task = new Task(normalizeTaskWritePayload({ startTime: '08:00', notifyBefore: 0,
    occurrenceOverrides: { a: { notifyBefore: 0 }, b: { startTime: '', notifyBefore: 5 } } }));
  assert.equal(task.notifyBefore, 0);
  assert.equal(task.occurrenceOverrides.get('a').notifyBefore, 0);
  assert.equal(task.occurrenceOverrides.get('b').notifyBefore, undefined);
});
