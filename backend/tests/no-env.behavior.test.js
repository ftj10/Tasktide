const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const dotenv = require('dotenv');

test('dotenv config with default or custom paths never reads settings', t => {
  const read = t.mock.method(fs, 'readFileSync', () => { throw new Error('unexpected file read'); });
  dotenv.config();
  dotenv.config({ path: 'synthetic-test-settings', override: true });
  assert.equal(read.mock.callCount(), 0);
  assert.ok(process.env.JWT_SECRET);
});

test('server loads its settings by absolute path before loading aiKeys', t => {
  const server = require.resolve('../server');
  const config = t.mock.method(dotenv, 'config');
  const load = Module._load;
  let loadedAiKeys = false;
  t.mock.method(Module, '_load', function (request, parent, isMain) {
    if (request === './aiKeys' && parent?.filename === server) {
      loadedAiKeys = true;
      assert.deepEqual(config.mock.calls[0]?.arguments, [{ path: path.join(path.dirname(server), '.env') }]);
    }
    return load.call(this, request, parent, isMain);
  });
  require(server);
  assert.equal(loadedAiKeys, true);
});
