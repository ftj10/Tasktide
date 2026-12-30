// INPUT: VAPID configuration sources, stored push subscriptions, and notification payloads
// OUTPUT: behavior coverage for Web Push helper configuration and payload mapping
// EFFECT: Verifies push notifications can be configured and sent without real filesystem or web-push calls
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_PUSH_SUBJECT,
  configureWebPush,
  getPushPublicKey,
  loadVapidKeys,
  sendWebPushNotification,
  toWebPushSubscription,
} = require('../pushNotifications');

test('behavior: loadVapidKeys returns keys from environment when both keys are set', () => {
  const keys = loadVapidKeys({
    env: {
      VAPID_PUBLIC_KEY: 'env-public',
      VAPID_PRIVATE_KEY: 'env-private',
    },
    fsModule: {
      existsSync: () => {
        throw new Error('filesystem should not be read');
      },
    },
  });

  assert.deepEqual(keys, {
    publicKey: 'env-public',
    privateKey: 'env-private',
  });
});

test('behavior: loadVapidKeys reads keys from file when environment keys are absent', () => {
  const keys = loadVapidKeys({
    env: {},
    vapidFilePath: '/tmp/vapid.json',
    fsModule: {
      existsSync: () => true,
      readFileSync: (filePath, encoding) => {
        assert.equal(filePath, '/tmp/vapid.json');
        assert.equal(encoding, 'utf8');
        return JSON.stringify({ publicKey: 'file-public', privateKey: 'file-private' });
      },
    },
  });

  assert.deepEqual(keys, {
    publicKey: 'file-public',
    privateKey: 'file-private',
  });
});

test('behavior: loadVapidKeys generates and writes keys when no source exists', () => {
  let writtenFilePath;
  let writtenContents;

  const keys = loadVapidKeys({
    env: {},
    vapidFilePath: '/tmp/vapid.json',
    fsModule: {
      existsSync: () => false,
      writeFileSync: (filePath, contents) => {
        writtenFilePath = filePath;
        writtenContents = contents;
      },
    },
    generateKeys: () => ({ publicKey: 'generated-public', privateKey: 'generated-private' }),
  });

  assert.deepEqual(keys, {
    publicKey: 'generated-public',
    privateKey: 'generated-private',
  });
  assert.equal(writtenFilePath, '/tmp/vapid.json');
  assert.equal(writtenContents, JSON.stringify(keys, null, 2));
});

test('behavior: getPushPublicKey returns the public VAPID key', () => {
  const publicKey = getPushPublicKey({
    env: {
      VAPID_PUBLIC_KEY: 'env-public',
      VAPID_PRIVATE_KEY: 'env-private',
    },
  });

  assert.equal(publicKey, 'env-public');
});

test('behavior: configureWebPush applies subject and loaded VAPID keys', () => {
  const calls = [];
  const webPushClient = {
    setVapidDetails: (...args) => {
      calls.push(args);
    },
  };

  const result = configureWebPush({
    env: { WEB_PUSH_SUBJECT: 'mailto:test@example.com' },
    webPushClient,
    loadKeys: () => ({ publicKey: 'public', privateKey: 'private' }),
  });

  assert.equal(result, webPushClient);
  assert.deepEqual(calls, [['mailto:test@example.com', 'public', 'private']]);
});

test('behavior: configureWebPush uses the default subject when none is configured', () => {
  const calls = [];

  configureWebPush({
    env: {},
    webPushClient: {
      setVapidDetails: (...args) => {
        calls.push(args);
      },
    },
    loadKeys: () => ({ publicKey: 'public', privateKey: 'private' }),
  });

  assert.deepEqual(calls, [[DEFAULT_PUSH_SUBJECT, 'public', 'private']]);
});

test('behavior: toWebPushSubscription maps stored subscriptions to Web Push payload format', () => {
  assert.deepEqual(toWebPushSubscription({
    endpoint: 'https://push.example/subscription',
    expirationTime: 123,
    keys: {
      p256dh: 'p256dh-value',
      auth: 'auth-value',
    },
  }), {
    endpoint: 'https://push.example/subscription',
    expirationTime: 123,
    keys: {
      p256dh: 'p256dh-value',
      auth: 'auth-value',
    },
  });
});

test('behavior: toWebPushSubscription uses empty key strings when stored keys are missing', () => {
  assert.deepEqual(toWebPushSubscription({
    endpoint: 'https://push.example/subscription',
  }), {
    endpoint: 'https://push.example/subscription',
    expirationTime: null,
    keys: {
      p256dh: '',
      auth: '',
    },
  });
});

test('behavior: sendWebPushNotification delivers the generated request and settles on its status', async (t) => {
  const { EventEmitter } = require('node:events');
  const request = new EventEmitter();
  const response = new EventEmitter();
  response.statusCode = 201;
  response.destroy = t.mock.fn();
  request.end = t.mock.fn(() => request.emit('response', response));
  const transport = t.mock.method(require('node:https'), 'request', () => request);
  const calls = [];
  const webPushClient = {
    setVapidDetails: () => {},
    generateRequestDetails: (...args) => {
      calls.push(args);
      return { endpoint: args[0].endpoint, method: 'POST', headers: { TTL: 60 }, body: Buffer.from('generated') };
    },
  };

  const result = await sendWebPushNotification(
    {
      endpoint: 'https://push.example/subscription',
      keys: { p256dh: 'p256dh-value', auth: 'auth-value' },
    },
    { title: 'Task soon', body: 'Start at 10:00' },
    {
      webPushClient,
      loadKeys: () => ({ publicKey: 'public', privateKey: 'private' }),
    }
  );

  assert.deepEqual(calls, [[
    {
      endpoint: 'https://push.example/subscription',
      expirationTime: null,
      keys: { p256dh: 'p256dh-value', auth: 'auth-value' },
    },
    JSON.stringify({ title: 'Task soon', body: 'Start at 10:00' }),
  ]]);
  assert.deepEqual(result, { statusCode: 201 });
  const [endpoint, options] = transport.mock.calls[0].arguments;
  assert.equal(endpoint, 'https://push.example/subscription');
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, { TTL: 60 });
  assert.deepEqual(request.end.mock.calls[0].arguments, [Buffer.from('generated')]);
  assert.equal(response.destroy.mock.callCount(), 1);
  response.emit('error', new Error('response closed'));
  request.emit('error', new Error('request closed'));
});

test('behavior: HTTPS delivery closes each connection after status or deadline', { timeout: 15000 }, async (t) => {
  const { execFileSync, spawn } = require('node:child_process');
  const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
  const { once } = require('node:events');
  const { tmpdir } = require('node:os');
  const path = require('node:path');
  const https = require('node:https');
  const tls = require('node:tls');
  const { dispatchDueNotifications } = require('../notificationScheduler');
  const dir = mkdtempSync(path.join(tmpdir(), 'tasktide-test-tls-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = path.join(dir, 'test-key.pem');
  const cert = path.join(dir, 'test-cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  for (const mode of ['normal', 'gone', 'headers', 'pending']) {
    await t.test(mode, { timeout: 3000 }, async (t) => {
      const peer = spawn(process.execPath, [path.join(__dirname, 'helpers/push-https-peer.js'), key, cert, mode],
        { stdio: ['ignore', 'pipe', 'inherit', 'pipe'] });
      t.after(() => peer.kill());
      let observed = '';
      peer.stdout.on('data', chunk => { observed += chunk; });
      const closed = once(peer, 'close');
      const agent = new https.Agent();
      agent.createConnection = () => tls.connect({ socket: peer.stdio[3], servername: 'localhost', ca: readFileSync(cert) });
      t.after(() => agent.destroy());
      const errors = [];
      const result = await dispatchDueNotifications({
        now: new Date('2026-04-28T10:00:20Z'),
        pushTimeoutMs: 800,
        userModel: { find: async () => [{ morningTime: '10:00', pushSubscriptions: [{ endpoint: 'https://localhost/push' }] }], updateOne: async () => {} },
        taskModel: { find: async () => [{ id: 'milk', title: 'Milk', type: 'ONCE', date: '2026-04-28' }] },
        sendNotification: (device, payload, options) => sendWebPushNotification(device, payload, {
          ...options, agent, loadKeys: () => ({}), webPushClient: {
            setVapidDetails() {},
            generateRequestDetails: () => ({ endpoint: device.endpoint, method: 'POST', body: Buffer.from('test') }),
          },
        }),
        logger: { error: (_, error) => errors.push(error) },
      });
      assert.deepEqual(result, {
        sentCount: mode === 'normal' || mode === 'headers' ? 1 : 0,
        removedSubscriptionCount: mode === 'gone' ? 1 : 0,
      });
      assert.equal(errors.length, mode === 'pending' ? 1 : 0);
      assert.deepEqual(await closed, [0, null]);
      assert.equal(observed, 'closed');
    });
  }
});
