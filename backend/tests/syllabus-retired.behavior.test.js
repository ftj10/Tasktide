const test = require('node:test');
const assert = require('node:assert/strict');
const { invokeApp } = require('./helpers/http');

test('server runs outside its folder without settings or shared syllabus routes', async t => {
  const cwd = process.cwd();
  t.after(() => process.chdir(cwd));
  process.chdir(__dirname);
  delete process.env.ANTHROPIC_API_KEY;
  const { app } = require('../server');
  assert.equal((await invokeApp(app, '/ping')).statusCode, 200);
  for (const path of ['/syllabus/analyze', '/syllabus/generate-drafts', '/syllabus/detect-ambiguities', '/api/syllabus/detect-ambiguities']) {
    assert.equal((await invokeApp(app, path, { method: 'POST' })).statusCode, 404, path);
  }
});
