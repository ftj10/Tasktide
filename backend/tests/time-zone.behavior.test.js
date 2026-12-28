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
