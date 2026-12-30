const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../package.json');
const lock = require('../package-lock.json');

test('the manifest and lockfile require a Node 22 release with Canadian time zone updates', () => {
  assert.deepEqual(manifest.engines, { node: '>=22.24.0 <23' });
  assert.deepEqual(lock.packages[''].engines, manifest.engines);
});
