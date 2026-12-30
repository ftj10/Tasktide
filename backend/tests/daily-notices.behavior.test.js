// INPUT: the example file that the app's tests read too
// OUTPUT: behavior coverage for the content of the morning and evening messages
// EFFECT: Fails when the server and the app no longer follow the same rules
const test = require('node:test');
const assert = require('node:assert/strict');
const examples = require('./fixtures/daily-notices.json');
const { collectDay, writeDay } = require('../dailyNotices');

for (const { name, tasks, today, zone, repeat, language, morning, evening } of examples) {
  test(`daily messages: ${name}`, () => {
    const day = collectDay(tasks, today, zone, repeat);
    assert.deepEqual(writeDay(day, 'morning', language), morning);
    assert.deepEqual(writeDay(day, 'evening', language), evening);
  });
}
