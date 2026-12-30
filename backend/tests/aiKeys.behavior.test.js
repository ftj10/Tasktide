const test = require('node:test');
const assert = require('node:assert/strict');
const { key } = require('./helpers/aiKey');

function load(value) {
  if (value == null) delete process.env.AI_KEY_SECRET;
  else process.env.AI_KEY_SECRET = value;
  delete require.cache[require.resolve('../aiKeys')];
  return require('../aiKeys');
}

test('only canonical 32-byte secrets enable storage and invalid settings warn once', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(load().available, false);
  assert.equal(warn.mock.callCount(), 0);
  const base64 = Buffer.alloc(32, 5).toString('base64');
  for (const value of ['', 'z'.repeat(64), 'a'.repeat(62), 'b'.repeat(66), base64 + ' ', base64.slice(1), 'A'.repeat(44)]) {
    warn.mock.resetCalls();
    assert.equal(load(value).available, false);
    assert.equal(warn.mock.callCount(), 1);
    if (value) assert.ok(!JSON.stringify(warn.mock.calls).includes(value));
  }
  assert.ok(load(base64).available);
  assert.ok(load('AB'.repeat(32)).available);
});

test('fresh revisions and IVs, authenticated account, provider and sealed parts', () => {
  const { seal, open } = load('ab'.repeat(32));
  const entry = seal('a', key);
  const next = seal('a', key);
  assert.equal(open(entry), key);
  assert.equal(entry.last4, '1234');
  assert.equal(entry.company, 'claude');
  assert.equal(Buffer.from(entry.iv, 'base64').length, 12);
  for (const field of ['iv', 'revision', 'encrypted']) assert.notEqual(entry[field], next[field]);
  for (const field of ['encrypted', 'iv', 'tag']) {
    const value = entry[field];
    for (const i of [0, value.length - 1]) {
      const changed = value.slice(0, i) + (value[i] === 'A' ? 'B' : 'A') + value.slice(i + 1);
      assert.equal(open({ ...entry, [field]: changed }), null);
    }
  }
  assert.equal(open({ ...entry, userId: 'b' }), null);
  assert.equal(open({ ...entry, company: 'other' }), null);
  assert.equal(load('cd'.repeat(32)).open(entry), null);
});

test('one encrypted entry per string account id', () => {
  const AiKey = require('../models/AiKey');
  const entry = load('ab'.repeat(32)).seal('a', key);
  const doc = new AiKey(entry);
  assert.equal(doc.validateSync(), undefined);
  assert.equal(AiKey.schema.path('userId').options.unique, true);
  assert.deepEqual(doc.toObject(), { ...entry, _id: doc._id });
});
