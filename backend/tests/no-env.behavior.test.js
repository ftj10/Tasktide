const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dotenv = require('dotenv');

test('dotenv config with default or custom paths never reads settings', t => {
  const read = t.mock.method(fs, 'readFileSync', () => { throw new Error('unexpected file read'); });
  dotenv.config();
  dotenv.config({ path: 'synthetic-test-settings', override: true });
  assert.equal(read.mock.callCount(), 0);
  assert.ok(process.env.JWT_SECRET);
});
