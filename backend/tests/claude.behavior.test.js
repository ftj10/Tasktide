const test = require('node:test');
const assert = require('node:assert/strict');
const { key } = require('./helpers/aiKey');
Object.assign(process.env, {
  ANTHROPIC_BASE_URL: 'https://example.invalid', ANTHROPIC_API_KEY: 'wrong', ANTHROPIC_AUTH_TOKEN: 'wrong',
  ANTHROPIC_CUSTOM_HEADERS: 'Authorization: wrong\nX-Test: wrong', ANTHROPIC_LOG: 'debug',
});
const { ask, check } = require('../claude');
const options = { maxTokens: 42, timeout: 1000 };
const event = data => 'event: ' + data.type + '\ndata: ' + JSON.stringify(data) + '\n\n';
const start = event({ type: 'message_start', message: { type: 'message', content: [], usage: {} } });
function answer(stop_reason = 'end_turn', texts = ['one', 'two']) {
  return new Response(start + texts.map((text, index) =>
    event({ type: 'content_block_start', index, content_block: { type: 'text', text } }) +
    event({ type: 'content_block_stop', index })).join('') +
    event({ type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 2 } }) +
    event({ type: 'message_stop' }));
}

test('one pinned streaming request ignores environment credentials, redirects and logs', async t => {
  let headers;
  const fetch = t.mock.method(globalThis, 'fetch', async (_, init) => { headers = new Headers(init.headers); return answer(); });
  const logs = ['debug', 'log', 'info', 'warn', 'error'].map(name => t.mock.method(console, name, () => {}));
  assert.deepEqual(await ask(key, 'hello', options), { text: 'onetwo' });
  assert.equal(fetch.mock.callCount(), 1);
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(url).origin + new URL(url).pathname, 'https://api.anthropic.com/v1/messages');
  assert.equal(init.redirect, 'error');
  assert.equal(headers.get('x-api-key'), null);
  assert.equal(headers.get('authorization'), 'Bearer ' + key);
  assert.equal(headers.get('x-test'), null);
  assert.match(headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/);
  assert.deepEqual(JSON.parse(init.body), {
    model: 'claude-opus-5-6', output_config: { effort: 'medium' }, max_tokens: 42,
    stream: true, messages: [{ role: 'user', content: 'hello' }], fallbacks: 'default',
  });
  assert.ok(logs.every(log => !log.mock.callCount()));
});

test('HTTP and stream failures expose only a reason, without retries', async t => {
  let response;
  const fetch = t.mock.method(globalThis, 'fetch', async () => response());
  const logs = ['debug', 'log', 'info', 'warn', 'error'].map(name => t.mock.method(console, name, () => {}));
  for (const [status, type, reason, message = '', error_code] of [
    [401, 'authentication_error', 'wrong_key'], [402, 'billing_error', 'no_credit'],
    [403, 'permission_error', 'no_model'], [404, 'not_found_error', 'no_model'],
    [413, 'request_too_large', 'too_long'], [429, 'rate_limit_error', 'busy'],
    [529, 'overloaded_error', 'busy'], [500, 'api_error', 'busy'], [418, 'other', 'no_answer'],
    [400, 'invalid_request_error', 'workspace', 'This API key is not scoped to a workspace'],
    [400, 'invalid_request_error', 'no_credit', 'You have reached your specified'],
    [400, 'invalid_request_error', 'no_credit', 'Your credit balance is too low'],
    [400, 'invalid_request_error', 'no_model', 'In order to access this model'],
    [400, 'invalid_request_error', 'too_long', 'prompt is too long'],
    [400, 'invalid_request_error', 'no_answer', 'other'],
    ...['enforced', 'contract'].map(prefix => [429, 'rate_limit_error', 'no_credit', '', prefix + '_spend_limit_reached']),
  ]) {
    const data = { type: 'error', error: { type, message: message + ' ' + key, details: { error_code } }, request_id: key };
    for (const stream of [false, true]) {
      response = () => stream ? new Response(start + event(data)) : Response.json(data, { status });
      fetch.mock.resetCalls();
      assert.deepEqual(await ask(key, 'hello', options), { reason }, status + ' stream=' + stream);
      assert.equal(fetch.mock.callCount(), 1);
    }
  }
  response = () => { throw new Error(key); };
  assert.deepEqual(await ask(key, 'hello', options), { reason: 'no_answer' });
  assert.ok(logs.every(log => !log.mock.callCount()));
});

test('checks accept completed answers only, even if cut short, refused or empty', async t => {
  let response;
  const fetch = t.mock.method(globalThis, 'fetch', async () => response());
  for (const [stop, reason] of [['max_tokens', 'too_long'], ['model_context_window_exceeded', 'too_long'],
    ['refusal', 'declined'], ['end_turn', 'unreadable']]) {
    response = () => answer(stop, []);
    assert.deepEqual(await ask(key, 'hi', options), { reason });
    assert.equal(await check(key), undefined);
    const init = fetch.mock.calls.at(-1).arguments[1];
    assert.equal(JSON.parse(init.body).max_tokens, 16);
    assert.deepEqual(JSON.parse(init.body).messages, [{ role: 'user', content: 'Reply with OK.' }]);
  }
  response = () => Response.json({}, { status: 413 });
  assert.equal(await check(key), 'too_long');
});

test('deadline and cancellation abort the connection after headers', { timeout: 2000 }, async t => {
  let closed = 0;
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(start));
      signal.addEventListener('abort', () => {
        closed++;
        controller.error(signal.reason);
      });
    },
  })));
  for (const signal of [AbortSignal.timeout(10), undefined]) {
    const keepAlive = setTimeout(() => {}, 300);
    try {
      assert.deepEqual(await ask(key, 'hi', { ...options, timeout: 50, signal }), { reason: 'no_answer' });
    } finally {
      clearTimeout(keepAlive);
    }
  }
  assert.equal(closed, 2);
});
