// INPUT: backend models, crypto helpers, and Express app
// OUTPUT: behavior coverage for auth, task, reminder, and help-question routes
// EFFECT: Verifies core backend feature flows without reaching external services
const test = require('node:test');
const assert = require('node:assert/strict');

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const Task = require('../models/Task');
const User = require('../models/User');
const Reminder = require('../models/Reminder');
const HelpQuestion = require('../models/HelpQuestion');
const { app, normalizeTaskWritePayload } = require('../server');
const { invokeApp } = require('./helpers/http');
const { getExpiredTaskFilter } = require('../taskRetention');

const originals = {
  env: {
    adminUsernames: process.env.ADMIN_USERNAMES,
    corsOrigin: process.env.CORS_ORIGIN,
    sessionCookieSameSite: process.env.SESSION_COOKIE_SAME_SITE,
    sessionCookieSecure: process.env.SESSION_COOKIE_SECURE,
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
  },
  bcrypt: {
    genSalt: bcrypt.genSalt,
    hash: bcrypt.hash,
    compare: bcrypt.compare,
  },
  jwt: {
    sign: jwt.sign,
    verify: jwt.verify,
  },
  user: {
    findOne: User.findOne,
    save: User.prototype.save,
    updateOne: User.updateOne,
  },
  task: {
    find: Task.find,
    deleteMany: Task.deleteMany,
    updateOne: Task.updateOne,
    updateMany: Task.updateMany,
    findOneAndUpdate: Task.findOneAndUpdate,
    findOneAndDelete: Task.findOneAndDelete,
  },
  reminder: {
    find: Reminder.find,
    deleteMany: Reminder.deleteMany,
    updateOne: Reminder.updateOne,
    findOneAndUpdate: Reminder.findOneAndUpdate,
    findOneAndDelete: Reminder.findOneAndDelete,
  },
  helpQuestion: {
    find: HelpQuestion.find,
    create: HelpQuestion.create,
    findOneAndDelete: HelpQuestion.findOneAndDelete,
  },
};

// INPUT: captured original module methods
// OUTPUT: restored test doubles
// EFFECT: Resets backend feature stubs between behavior tests
function resetStubs() {
  if (typeof originals.env.adminUsernames === 'string') {
    process.env.ADMIN_USERNAMES = originals.env.adminUsernames;
  } else {
    delete process.env.ADMIN_USERNAMES;
  }
  if (typeof originals.env.corsOrigin === 'string') {
    process.env.CORS_ORIGIN = originals.env.corsOrigin;
  } else {
    delete process.env.CORS_ORIGIN;
  }
  if (typeof originals.env.sessionCookieSameSite === 'string') {
    process.env.SESSION_COOKIE_SAME_SITE = originals.env.sessionCookieSameSite;
  } else {
    delete process.env.SESSION_COOKIE_SAME_SITE;
  }
  if (typeof originals.env.sessionCookieSecure === 'string') {
    process.env.SESSION_COOKIE_SECURE = originals.env.sessionCookieSecure;
  } else {
    delete process.env.SESSION_COOKIE_SECURE;
  }
  if (typeof originals.env.vapidPublicKey === 'string') {
    process.env.VAPID_PUBLIC_KEY = originals.env.vapidPublicKey;
  } else {
    delete process.env.VAPID_PUBLIC_KEY;
  }
  if (typeof originals.env.vapidPrivateKey === 'string') {
    process.env.VAPID_PRIVATE_KEY = originals.env.vapidPrivateKey;
  } else {
    delete process.env.VAPID_PRIVATE_KEY;
  }
  bcrypt.genSalt = originals.bcrypt.genSalt;
  bcrypt.hash = originals.bcrypt.hash;
  bcrypt.compare = originals.bcrypt.compare;
  jwt.sign = originals.jwt.sign;
  jwt.verify = originals.jwt.verify;
  User.findOne = originals.user.findOne;
  User.prototype.save = originals.user.save;
  User.updateOne = originals.user.updateOne;
  Task.find = originals.task.find;
  Task.deleteMany = originals.task.deleteMany;
  Task.updateOne = originals.task.updateOne;
  Task.updateMany = originals.task.updateMany;
  Task.findOneAndUpdate = originals.task.findOneAndUpdate;
  Task.findOneAndDelete = originals.task.findOneAndDelete;
  Reminder.find = originals.reminder.find;
  Reminder.deleteMany = originals.reminder.deleteMany;
  Reminder.updateOne = originals.reminder.updateOne;
  Reminder.findOneAndUpdate = originals.reminder.findOneAndUpdate;
  Reminder.findOneAndDelete = originals.reminder.findOneAndDelete;
  HelpQuestion.find = originals.helpQuestion.find;
  HelpQuestion.create = originals.helpQuestion.create;
  HelpQuestion.findOneAndDelete = originals.helpQuestion.findOneAndDelete;
}

test.afterEach(() => {
  resetStubs();
});

test('behavior: register hashes the password and saves the user', async () => {
  bcrypt.genSalt = async () => 'salt';
  bcrypt.hash = async (password) => `hashed:${password}`;
  User.findOne = async () => null;

  let savedUser;
  User.prototype.save = async function save() {
    assert.ok(this.sessionKey);
    savedUser = { username: this.username, password: this.password, role: this.role };
  };

  const result = await invokeApp(app, '/register', {
    method: 'POST',
    body: { username: 'tom', password: 'secret123' },
  });

  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json, { message: 'Registered' });
  assert.deepEqual(savedUser, { username: 'tom', password: 'hashed:secret123', role: 'USER' });
});

test('behavior: register trims and lowercases usernames before saving', async () => {
  bcrypt.genSalt = async () => 'salt';
  bcrypt.hash = async (password) => `hashed:${password}`;

  let lookupFilter;
  User.findOne = async (filter) => {
    lookupFilter = filter;
    return null;
  };

  let savedUser;
  User.prototype.save = async function save() {
    savedUser = { username: this.username, password: this.password, role: this.role };
  };

  const result = await invokeApp(app, '/register', {
    method: 'POST',
    body: { username: ' Casey ', password: 'strong-pass' },
  });

  assert.equal(result.statusCode, 201);
  assert.equal(String(lookupFilter.username), '/^casey$/i');
  assert.deepEqual(savedUser, { username: 'casey', password: 'hashed:strong-pass', role: 'USER' });
});

test('behavior: register rejects short usernames and weak passwords', async () => {
  let findOneCalls = 0;
  User.findOne = async () => {
    findOneCalls += 1;
    return null;
  };

  const shortUsernameResult = await invokeApp(app, '/register', {
    method: 'POST',
    body: { username: '  ', password: 'strong-pass' },
  });
  const shortPasswordResult = await invokeApp(app, '/register', {
    method: 'POST',
    body: { username: 'tom', password: '123' },
  });

  assert.equal(shortUsernameResult.statusCode, 400);
  assert.deepEqual(shortUsernameResult.json, { error: 'Username must be at least 3 characters' });
  assert.equal(shortPasswordResult.statusCode, 400);
  assert.deepEqual(shortPasswordResult.json, { error: 'Password must be at least 8 characters' });
  assert.equal(findOneCalls, 0);
});

test('behavior: login sets a session cookie for valid credentials', async () => {
  process.env.ADMIN_USERNAMES = 'tom';
  User.findOne = async () => ({ _id: 'user-1', username: 'tom', password: 'hashed', role: 'USER' });
  User.updateOne = async () => ({ matchedCount: 0 });
  bcrypt.compare = async () => true;
  jwt.sign = () => 'signed-token';

  const result = await invokeApp(app, '/login', {
    method: 'POST',
    body: { username: 'tom', password: 'secret' },
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.json.username, 'tom');
  assert.equal(result.json.role, 'ADMIN');
  assert.equal(typeof result.json.switchToken, 'string');
  assert.match(result.headers['set-cookie'], /tasktide_session=signed-token/);
  assert.match(result.headers['set-cookie'], /HttpOnly/);
});

test('behavior: login trims username and rejects blank auth fields', async () => {
  let lookupFilter;
  User.findOne = async (filter) => {
    lookupFilter = filter;
    return { _id: 'user-1', username: 'Casey', password: 'hashed', role: 'USER' };
  };
  bcrypt.compare = async () => true;
  jwt.sign = () => 'signed-token';

  const result = await invokeApp(app, '/login', {
    method: 'POST',
    body: { username: ' casey ', password: 'secret' },
  });
  const blankResult = await invokeApp(app, '/login', {
    method: 'POST',
    body: { username: '', password: '' },
  });

  assert.equal(result.statusCode, 200);
  assert.equal(String(lookupFilter.username), '/^casey$/i');
  assert.equal(result.json.username, 'Casey');
  assert.equal(result.json.role, 'USER');
  assert.equal(typeof result.json.switchToken, 'string');
  assert.equal(blankResult.statusCode, 400);
  assert.deepEqual(blankResult.json, { error: 'Username and password are required' });
});

test('behavior: login uses a cross-site session cookie for hosted frontend origins', async () => {
  delete process.env.SESSION_COOKIE_SAME_SITE;
  delete process.env.SESSION_COOKIE_SECURE;
  process.env.CORS_ORIGIN = 'https://tasktide.vercel.app';
  User.findOne = async () => ({ _id: 'user-1', username: 'tom', password: 'hashed', role: 'USER' });
  bcrypt.compare = async () => true;
  jwt.sign = () => 'signed-token';

  const result = await invokeApp(app, '/login', {
    method: 'POST',
    headers: {
      Host: 'tasktide-api.onrender.com',
      Origin: 'https://tasktide.vercel.app',
    },
    body: { username: 'tom', password: 'secret' },
  });

  assert.equal(result.statusCode, 200);
  assert.match(result.headers['set-cookie'], /SameSite=None/);
  assert.match(result.headers['set-cookie'], /Secure/);
});

test('behavior: login backfills a missing stored role for legacy users', async () => {
  User.findOne = async () => ({ _id: 'user-1', username: 'tom', password: 'hashed' });
  bcrypt.compare = async () => true;
  jwt.sign = () => 'signed-token';

  let updateFilter;
  let updatePayload;
  let updateOptions;
  User.updateOne = async (filter, payload, options) => {
    updateFilter = filter;
    updatePayload = payload;
    updateOptions = options;
    return { matchedCount: 1 };
  };

  const result = await invokeApp(app, '/login', {
    method: 'POST',
    body: { username: 'tom', password: 'secret' },
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.json.username, 'tom');
  assert.equal(result.json.role, 'USER');
  assert.equal(typeof result.json.switchToken, 'string');
  assert.deepEqual(updateFilter, { _id: 'user-1' });
  assert.deepEqual(updatePayload, { $set: { role: 'USER' } });
  assert.deepEqual(updateOptions, { runValidators: true });
});

test('behavior: login response includes a switchToken for the account switcher', async () => {
  User.findOne = async () => ({ _id: 'user-1', username: 'tom', password: 'hashed', role: 'USER' });
  User.updateOne = async () => ({ matchedCount: 0 });
  bcrypt.compare = async () => true;
  jwt.sign = (payload) => `signed-${payload.type ?? 'session'}`;

  const result = await invokeApp(app, '/login', {
    method: 'POST',
    body: { username: 'tom', password: 'secret' },
  });

  assert.equal(result.statusCode, 200);
  assert.equal(typeof result.json.switchToken, 'string');
  assert.ok(result.json.switchToken.length > 0);
});

test('behavior: account-switch sets a session cookie for a valid switch token', async () => {
  User.findOne = async () => ({ _id: 'user-1', username: 'tom', password: 'hashed', role: 'USER' });
  User.updateOne = async () => ({ matchedCount: 0 });
  jwt.verify = (_, __, callback) => callback(null, { type: 'switch', username: 'tom', userId: 'user-1', role: 'USER' });
  jwt.sign = () => 'new-session-token';

  const result = await invokeApp(app, '/account-switch', {
    method: 'POST',
    body: { username: 'tom', switchToken: 'valid-switch-token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { username: 'tom', role: 'USER' });
  assert.match(result.headers['set-cookie'], /tasktide_session=new-session-token/);
});

test('behavior: account-switch returns 401 for an expired or invalid switch token', async () => {
  jwt.verify = () => { throw new Error('jwt expired'); };

  const result = await invokeApp(app, '/account-switch', {
    method: 'POST',
    body: { username: 'tom', switchToken: 'expired-token' },
  });

  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.json, { error: 'Switch token invalid or expired' });
});

test('behavior: account-switch returns 401 when username does not match token payload', async () => {
  jwt.verify = (_, __, callback) => callback(null, { type: 'switch', username: 'casey', userId: 'user-2', role: 'USER' });

  const result = await invokeApp(app, '/account-switch', {
    method: 'POST',
    body: { username: 'tom', switchToken: 'valid-but-wrong-user' },
  });

  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.json, { error: 'Switch token invalid or expired' });
});

test('behavior: account-switch returns 400 when username or switchToken is missing', async () => {
  const missingToken = await invokeApp(app, '/account-switch', {
    method: 'POST',
    body: { username: 'tom' },
  });
  const missingUsername = await invokeApp(app, '/account-switch', {
    method: 'POST',
    body: { switchToken: 'some-token' },
  });

  assert.equal(missingToken.statusCode, 400);
  assert.equal(missingUsername.statusCode, 400);
});

test('behavior: account-token returns a switchToken without setting a session cookie', async () => {
  User.findOne = async () => ({ _id: 'user-2', username: 'casey', password: 'hashed', role: 'USER' });
  User.updateOne = async () => ({ matchedCount: 0 });
  bcrypt.compare = async () => true;
  jwt.sign = (payload) => `signed-${payload.type ?? 'session'}`;

  const result = await invokeApp(app, '/account-token', {
    method: 'POST',
    body: { username: 'casey', password: 'password1' },
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.json.username, 'casey');
  assert.equal(typeof result.json.switchToken, 'string');
  assert.ok(result.json.switchToken.length > 0);
  assert.equal(result.headers['set-cookie'], undefined);
});

test('behavior: account-token returns 400 for invalid credentials', async () => {
  User.findOne = async () => ({ _id: 'user-2', username: 'casey', password: 'hashed', role: 'USER' });
  bcrypt.compare = async () => false;

  const result = await invokeApp(app, '/account-token', {
    method: 'POST',
    body: { username: 'casey', password: 'wrongpassword' },
  });

  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.json, { error: 'Invalid credentials' });
});

test('behavior: session endpoint returns the authenticated user from the session cookie', async () => {
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: 'user-1', username: 'tom', role: 'ADMIN' });
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: 'tom', role: 'ADMIN' }));

  const result = await invokeApp(app, '/session', {
    headers: { Cookie: 'tasktide_session=signed-token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { username: 'tom', role: 'ADMIN' });
});

test('behavior: logout clears the session cookie', async () => {
  const result = await invokeApp(app, '/logout', {
    method: 'POST',
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { message: 'Logged out' });
  assert.match(result.headers['set-cookie'], /tasktide_session=/);
  assert.match(result.headers['set-cookie'], /Expires=Thu, 01 Jan 1970/);
});

test('behavior: unsafe cookie-authenticated requests reject untrusted browser origins', async () => {
  jwt.verify = () => {
    throw new Error('CSRF should run before auth');
  };

  const result = await invokeApp(app, '/tasks', {
    method: 'POST',
    headers: {
      Cookie: 'tasktide_session=signed-token',
      Origin: 'https://evil.example',
    },
    body: { id: 'task-1', title: 'Blocked task' },
  });

  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.json, { error: 'CSRF check failed' });
});

test('behavior: unsafe cookie-authenticated requests require an origin or referer', async () => {
  jwt.verify = () => {
    throw new Error('CSRF should run before auth');
  };

  const result = await invokeApp(app, '/tasks', {
    method: 'POST',
    headers: {
      Cookie: 'tasktide_session=signed-token',
    },
    body: { id: 'task-1', title: 'Blocked task' },
  });

  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.json, { error: 'CSRF check failed' });
});

test('behavior: unsafe cookie-authenticated requests accept configured frontend origins', async () => {
  process.env.CORS_ORIGIN = 'https://tasktide.example';
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: '507f1f77bcf86cd799439011', username: 'tom', role: 'USER' });
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.updateOne = async () => ({ upsertedCount: 1 });

  const result = await invokeApp(app, '/tasks', {
    method: 'POST',
    headers: {
      Cookie: 'tasktide_session=signed-token',
      Origin: 'https://tasktide.example',
      Host: 'api.tasktide.example',
    },
    body: { id: 'task-1', title: 'Allowed task' },
  });

  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json, { message: 'Created' });
});

test('behavior: authenticated help question fetch returns only the current user questions for standard users', async () => {
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: '507f1f77bcf86cd799439011', username: 'tom', role: 'USER' });

  let capturedFilter;
  let capturedProjection;
  let capturedSort;
  HelpQuestion.find = (filter, projection) => {
    capturedFilter = filter;
    capturedProjection = projection;
    return {
      sort: async (sortSpec) => {
        capturedSort = sortSpec;
        return [
          {
            id: 'q1',
            username: 'tom',
            question: 'How do I use week view?',
            createdAt: '2026-04-21T10:00:00.000Z',
          },
        ];
      },
    };
  };

  const result = await invokeApp(app, '/help-questions', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(capturedFilter, {
    $or: [
      { userId: '507f1f77bcf86cd799439011' },
      { userId: { $exists: false }, username: 'tom' },
      { userId: null, username: 'tom' },
    ],
  });
  assert.deepEqual(capturedProjection, { _id: 0, __v: 0, userId: 0 });
  assert.deepEqual(capturedSort, { createdAt: -1 });
  assert.deepEqual(result.json, [
    {
      id: 'q1',
      username: 'tom',
      question: 'How do I use week view?',
      createdAt: '2026-04-21T10:00:00.000Z',
    },
  ]);
});

test('behavior: authenticated help question fetch falls back to username for legacy rows when the session user id is missing', async () => {
  jwt.verify = (token, secret, callback) =>
    callback(null, { username: 'tom', role: 'USER' });

  let capturedFilter;
  HelpQuestion.find = (filter) => {
    capturedFilter = filter;
    return {
      sort: async () => [],
    };
  };

  const result = await invokeApp(app, '/help-questions', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(capturedFilter, {
    $or: [
      { userId: { $exists: false }, username: 'tom' },
      { userId: null, username: 'tom' },
    ],
  });
});

test('behavior: authenticated help question fetch returns all questions for admins', async () => {
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: 'user-1', username: 'tom', role: 'ADMIN' });
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: 'tom', role: 'ADMIN' }));

  let capturedFilter;
  HelpQuestion.find = (filter) => {
    capturedFilter = filter;
    return {
      sort: async () => [
        {
          id: 'q1',
          username: 'tom',
          question: 'How do I use week view?',
          createdAt: '2026-04-21T10:00:00.000Z',
        },
        {
          id: 'q2',
          username: 'alice',
          question: 'Can admins review everything?',
          createdAt: '2026-04-20T10:00:00.000Z',
        },
      ],
    };
  };

  const result = await invokeApp(app, '/help-questions', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(capturedFilter, {});
  assert.deepEqual(result.json, [
    {
      id: 'q1',
      username: 'tom',
      question: 'How do I use week view?',
      createdAt: '2026-04-21T10:00:00.000Z',
    },
    {
      id: 'q2',
      username: 'alice',
      question: 'Can admins review everything?',
      createdAt: '2026-04-20T10:00:00.000Z',
    },
  ]);
});

test('behavior: authenticated help question submission stores a new help question with the username', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: '507f1f77bcf86cd799439011', username: 'tom', role: 'USER' });

  let createdPayload;
  HelpQuestion.create = async (payload) => {
    createdPayload = payload;
    return payload;
  };

  const result = await invokeApp(app, '/help-questions', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
    body: {
      id: 'q1',
      question: 'How do I use week view?',
      createdAt: '2026-04-21T10:00:00.000Z',
    },
  });

  assert.equal(result.statusCode, 201);
  assert.equal(createdPayload.userId, '507f1f77bcf86cd799439011');
  assert.equal(createdPayload.username, 'tom');
  assert.equal(createdPayload.question, 'How do I use week view?');
  assert.notEqual(createdPayload.id, 'q1');
  assert.notEqual(createdPayload.createdAt, '2026-04-21T10:00:00.000Z');
  assert.match(createdPayload.id, /^[0-9a-f-]{36}$/i);
  assert.deepEqual(result.json, {
    id: createdPayload.id,
    username: 'tom',
    question: 'How do I use week view?',
    createdAt: createdPayload.createdAt,
  });
});

test('behavior: help question submission rejects sessions without a valid owner id', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { username: 'tom', role: 'USER' });

  const result = await invokeApp(app, '/help-questions', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
    body: {
      question: 'How do I use week view?',
    },
  });

  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.json, { error: 'Invalid session' });
});

test('behavior: non-admin help question delete is rejected', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom', role: 'USER' });

  const result = await invokeApp(app, '/help-questions/q1', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.json, { error: 'Admin access required' });
});

test('behavior: admin help question delete removes the selected question', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'admin-1', username: 'root', role: 'ADMIN' });
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: 'root', role: 'ADMIN' }));

  let deleteFilter;
  HelpQuestion.findOneAndDelete = async (filter) => {
    deleteFilter = filter;
    return { id: 'q1' };
  };

  const result = await invokeApp(app, '/help-questions/q1', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { message: 'Deleted' });
  assert.deepEqual(deleteFilter, { id: 'q1' });
});

test('behavior: authenticated task fetch returns the current user tasks', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });
  let cleanupFilter;
  Task.deleteMany = async (filter) => {
    cleanupFilter = filter;
    return { deletedCount: 1 };
  };
  let findFilter;
  Task.find = async (filter) => {
    findFilter = filter;
    return [
    {
      id: 'task-1',
      title: 'Review sprint',
      type: 'TEMPORARY',
      date: '2026-04-21',
    },
    ];
  };

  const result = await invokeApp(app, '/tasks', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(findFilter, { userId: 'user-1', deletedAt: null });
  const usedAt = new Date(cleanupFilter.$or[0].deletedAt.$lt);
  usedAt.setDate(usedAt.getDate() + 30);
  assert.deepEqual(cleanupFilter, { userId: 'user-1', ...getExpiredTaskFilter(usedAt) });
  assert.deepEqual(result.json, [
    {
      id: 'task-1',
      title: 'Review sprint',
      type: 'TEMPORARY',
      date: '2026-04-21',
    },
  ]);
});

test('behavior: task create stores one task for the authenticated user', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });
  Task.deleteMany = async () => ({ deletedCount: 0 });

  let updateFilter;
  let updatePayload;
  let updateOptions;
  Task.updateOne = async (filter, payload, options) => {
    updateFilter = filter;
    updatePayload = payload;
    updateOptions = options;
    return { upsertedCount: 1 };
  };

  const result = await invokeApp(app, '/tasks', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
    body: {
      id: 'task-2',
      title: 'Write release notes',
      type: 'ONCE',
      beginDate: '2026-04-22',
      date: '2026-04-22',
    },
  });

  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json, { message: 'Created' });
  assert.deepEqual(updateFilter, { id: 'task-2', userId: 'user-1', deletedAt: null });
  assert.deepEqual(updatePayload, {
    $set: {
      id: 'task-2',
      title: 'Write release notes',
      type: 'ONCE',
      date: '2026-04-22',
      userId: 'user-1',
      completedAt: null,
    },
    $unset: { ...unsetOnce, endDate: 1, cleanup: 1 },
  });
  assert.deepEqual(updateOptions, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
});

test('behavior: repeated task create keeps one saved task for the authenticated user', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.updateOne = async () => ({ upsertedCount: 0 });

  const result = await invokeApp(app, '/tasks', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
    body: {
      id: 'task-2',
      title: 'Write release notes',
      type: 'ONCE',
      beginDate: '2026-04-22',
      date: '2026-04-22',
    },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { message: 'Already saved' });
});

const onceSchedule = { type: 'ONCE', date: '2026-05-01', endDate: '2026-05-03' };
const weeklySchedule = {
  type: 'RECURRING',
  beginDate: '2026-05-01',
  recurrence: { frequency: 'WEEKLY', weekdays: [5] },
  occurrenceOverrides: { '2026-05-08': { deleted: true } },
};
const unsetOnce = { done: 1, beginDate: 1, weekday: 1, recurrence: 1, occurrenceOverrides: 1 };

for (const [name, method, path, stored, incoming, schedule, unset] of [
  ['POST updates an existing weekly task', 'POST', '/tasks', weeklySchedule, onceSchedule, onceSchedule, unsetOnce],
  ['batch updates an existing weekly task', 'POST', '/tasks/batch', weeklySchedule, onceSchedule, onceSchedule, unsetOnce],
  ['PUT changes weekly to multi-day', 'PUT', '/tasks/task-2', weeklySchedule, onceSchedule, onceSchedule, unsetOnce],
  ['PUT changes multi-day to weekly', 'PUT', '/tasks/task-2', onceSchedule, { ...onceSchedule, ...weeklySchedule },
    weeklySchedule, { date: 1, endDate: 1, done: 1, weekday: 1, deadline: 1, deadlineNotice: 1, parentId: 1 }],
  ['PUT shortens multi-day to one day', 'PUT', '/tasks/task-2', onceSchedule, { ...onceSchedule, endDate: onceSchedule.date },
    { type: 'ONCE', date: onceSchedule.date }, { ...unsetOnce, endDate: 1 }],
]) {
  test('behavior: ' + name, async t => {
    const now = new Date('2026-05-01T12:00:00Z');
    if (path === '/tasks/batch') t.mock.timers.enable({ apis: ['Date'], now });
    jwt.verify = (_, __, callback) => callback(null, { userId: 'user-1' });
    Task.deleteMany = async () => ({ deletedCount: 0 });
    const identity = { id: 'task-2', userId: 'user-1' };
    const saved = { ...identity, ...stored, weekday: 5, done: false };
    let write;
    Task[method === 'PUT' ? 'findOneAndUpdate' : 'updateOne'] = async (filter, update, options) => {
      write = { filter, update, options };
      Object.assign(saved, update.$set);
      for (const field of Object.keys(update.$unset ?? {})) delete saved[field];
      return method === 'PUT' ? saved : { upsertedCount: 0 };
    };
    const payload = { id: identity.id, title: 'Meeting', deletedAt: method === 'PUT' ? '2026-12-23' : null, ...incoming };
    const result = await invokeApp(app, path, {
      method,
      headers: { Authorization: 'Bearer token' },
      body: path === '/tasks/batch' ? { tasks: [payload] } : payload,
    });
    const expected = { ...identity, title: 'Meeting', ...schedule, completedAt: null };
    if (path === '/tasks/batch') expected.updatedAt = now;
    assert.equal(result.statusCode, path === '/tasks/batch' ? 201 : 200);
    assert.deepEqual(write.filter, { ...identity, deletedAt: null });
    assert.deepEqual(write.update, { $set: expected, $unset: { ...unset, cleanup: 1 } });
    assert.ok(Object.keys(unset).every(field => !Object.hasOwn(write.update.$set, field)));
    assert.deepEqual(saved, expected);
    assert.deepEqual(write.options, method === 'PUT'
      ? { returnDocument: 'after', runValidators: true }
      : { upsert: true, runValidators: true, setDefaultsOnInsert: true,
          ...(path === '/tasks/batch' && { timestamps: { updatedAt: false } }) });
  });
}

for (const [name, updatedAt, kept] of [
  ['keeps the time of the edit', '2026-04-22T10:00:00.000Z', true],
  ['uses the server time for a missing edit time', undefined, false],
  ['uses the server time for an invalid edit time', 'yesterday', false],
  ['does not store an edit time in the future', '2999-01-01T00:00:00.000Z', false],
]) {
  for (const [method, path] of [['POST', '/tasks'], ['PUT', '/tasks/task-2'], ['POST', '/tasks/batch']]) {
    test(`behavior: ${method} ${path} ${name}`, async t => {
      const batch = path === '/tasks/batch';
      const now = new Date('2026-05-01T12:00:00Z');
      if (batch) t.mock.timers.enable({ apis: ['Date'], now });
      jwt.verify = (_, __, callback) => callback(null, { userId: 'user-1' });
      Task.deleteMany = async () => ({ deletedCount: 0 });
      let write;
      Task[method === 'PUT' ? 'findOneAndUpdate' : 'updateOne'] = async (_filter, update, options) => {
        write = { update, options };
        return { upsertedCount: 0 };
      };
      const payload = { id: 'task-2', title: 'Meeting', ...onceSchedule, updatedAt };
      await invokeApp(app, path, {
        method,
        headers: { Authorization: 'Bearer token' },
        body: path === '/tasks/batch' ? { tasks: [payload] } : payload,
      });
      assert.deepEqual(write.update.$set.updatedAt, kept ? updatedAt : batch ? now : undefined);
      assert.deepEqual(write.options.timestamps, kept || batch ? { updatedAt: false } : undefined);
    });
  }
}

const writeRoutes = [['POST', '/tasks'], ['PUT', '/tasks/task-2'], ['POST', '/tasks/batch']];

function stubTaskWrites() {
  const writes = [];
  const record = result => async (_filter, update) => {
    writes.push(update);
    return result;
  };
  jwt.verify = (_, __, callback) => callback(null, { userId: 'user-1' });
  Task.deleteMany = async () => {
    writes.push('cleanup');
    return { deletedCount: 0 };
  };
  Task.find = async () => [];
  Task.updateOne = record({ upsertedCount: 1 });
  Task.findOneAndUpdate = record({ id: 'task-2' });
  return writes;
}

function writeTask(method, path, task) {
  const payload = { id: 'task-2', title: 'Meeting', ...task };
  const valid = { id: 'task-1', title: 'Valid', ...onceSchedule };
  return invokeApp(app, path, {
    method,
    headers: { Authorization: 'Bearer token' },
    body: path === '/tasks/batch' ? { tasks: [valid, payload] } : payload,
  });
}

for (const [name, task, error] of [
  ...[['UTC'], 3, 'x'.repeat(65)].map(timeZone => [`zone ${timeZone}`, { timeZone }, 'Invalid time zone']),
  ...['1', false, 2, 0, 1.5, -2].map(deadlineNotice => [`deadlineNotice ${deadlineNotice}`, { deadlineNotice }, 'Invalid deadlineNotice']),
  ...['5', false, 2.5, -2, 1441].flatMap(notifyBefore => [
    [`notifyBefore ${notifyBefore}`, { notifyBefore }, 'Invalid notifyBefore'],
    [`day notifyBefore ${notifyBefore}`, { occurrenceOverrides: { '2026-01-10': { notifyBefore } } }, 'Invalid notifyBefore'],
  ]),
  ['unknown mode', { timeMode: 'local' }, 'Invalid timeMode'],
  ...['no', 1].map(value => [`trackCompletion ${value}`, { trackCompletion: value }, 'Invalid trackCompletion']),
  ...['2026-02-30', '2026-1-1'].map(deadline => [deadline, { deadline }, 'Invalid deadline']),
  ...[{ date: '2027-01-01' }, { beginDate: '2027-01-01' }, { date: '2026-12-15', endDate: '2027-01-01' }].map(days =>
    [JSON.stringify(days), { ...days, deadline: '2026-12-31' }, 'Invalid deadline']),
  ...[5, '', 'task-2'].map(parentId => [`invalid parent ${parentId}`, { parentId }, 'Invalid parentId']),
  ['an unknown horizon', { type: 'ONCE', date: null, horizon: 'SOON' }, 'Invalid horizon'],
  ['an empty horizon', { type: 'ONCE', date: null, horizon: '' }, 'Invalid horizon'],
  ['a horizon that is not text', { type: 'ONCE', date: null, horizon: ['NEXT'] }, 'Invalid horizon'],
  ['a date that does not exist', { type: 'ONCE', date: '2026-02-30' }, 'Invalid date'],
  ['a month that does not exist', { type: 'ONCE', date: '2026-13-01' }, 'Invalid date'],
  ['a date with a time', { type: 'ONCE', date: '2026-05-01T00:00:00.000Z' }, 'Invalid date'],
  ['a date that is not text', { type: 'ONCE', date: 20260501 }, 'Invalid date'],
  ['a malformed end date', { type: 'ONCE', date: '2026-05-01', endDate: 'Friday' }, 'Invalid endDate'],
  ['a malformed begin date', { ...weeklySchedule, beginDate: '2026-5-1' }, 'Invalid beginDate'],
  ['a recurring task without a start', { ...weeklySchedule, beginDate: undefined }, 'Recurring tasks need a start date'],
  ['a recurring task with an empty start', { ...weeklySchedule, beginDate: '', date: null }, 'Recurring tasks need a start date'],
]) {
  for (const [method, path] of writeRoutes) {
    test(`behavior: ${method} ${path} refuses ${name} and changes nothing`, async () => {
      const writes = stubTaskWrites();
      const result = await writeTask(method, path, task);
      assert.equal(result.statusCode, 400);
      assert.deepEqual(result.json, { error });
      assert.deepEqual(writes, []);
    });
  }
}

for (const [name, task, set] of [
  ...[-1, 1, 3, 7, null].map(deadlineNotice => [`deadline notice ${deadlineNotice}`, { type: 'ONCE', deadline: '2027-01-01', deadlineNotice }, { deadlineNotice: deadlineNotice === 1 ? null : deadlineNotice }]),
  ...[-1, 0, 1440, null].map(notifyBefore => [`lead ${notifyBefore}`, { startTime: '08:00', notifyBefore }, { notifyBefore }]),
  ['cleared time', { type: 'ONCE', startTime: '', notifyBefore: 5 }, { notifyBefore: null }],
  ...['Mars/Base', '', 'Etc/Unknown', 'america/toronto'].map(timeZone => [
    `canonical zone ${timeZone}`, { timeZone }, { timeZone: timeZone === 'america/toronto' ? 'America/Toronto' : null },
  ]),
  ...['follow', 'keep', null].map(timeMode => {
    const fields = { timeMode, timeZone: timeMode ? 'America/Toronto' : null };
    return [`travel ${timeMode}`, fields, fields];
  }),
  ...[false, true, null].map(value => [`trackCompletion ${value}`, { trackCompletion: value }, { trackCompletion: value }]),
  ['no parent', { date: '2026-12-31', parentId: null }, { parentId: null }],
  ...['', null, '2026-12-31'].map(deadline => [`deadline ${deadline}`, { date: '2026-12-31', deadline, parentId: 'x' }, { deadline: deadline || null, parentId: 'x' }]),
  ['an undated task with a horizon', { type: 'ONCE', date: null, horizon: 'DIRECTION' }, { date: null, horizon: 'DIRECTION' }],
  ...[null, ''].map(date => [`an undated task with old days after its deadline, date ${JSON.stringify(date)}`,
    { type: 'ONCE', date, beginDate: '2027-01-01', endDate: '2027-01-02', deadline: '2026-12-31' }, { date: null, deadline: '2026-12-31' }]),
  ['an empty date as no date', { type: 'ONCE', date: '', beginDate: '2026-05-01', endDate: '2026-05-03' }, { date: null }],
  ['a cleared horizon', { type: 'ONCE', date: '2026-05-01', horizon: null }, { date: '2026-05-01', horizon: null }],
  ['a recurring task that has its start in date', { ...weeklySchedule, deadline: 'invalid', parentId: 5, beginDate: undefined, date: '2026-05-01' }, { beginDate: '2026-05-01' }],
  ['a legacy permanent task without a start', { type: 'PERMANENT', weekday: 3 }, { type: 'PERMANENT' }],
  ['a legacy temporary task without a start', { type: 'TEMPORARY' }, { type: 'TEMPORARY' }],
]) {
  for (const [method, path] of writeRoutes) {
    test(`behavior: ${method} ${path} saves ${name}`, async () => {
      const writes = stubTaskWrites();
      const result = await writeTask(method, path, task);
      assert.ok(result.statusCode < 300);
      const { $set, $unset } = writes.at(-1);
      for (const [field, value] of Object.entries(set)) assert.equal($set[field], value);
      for (const field of ['deadline', 'parentId']) {
        if (['RECURRING', 'PERMANENT'].includes(task.type)) {
          assert.equal($unset[field], 1);
          assert.equal(Object.hasOwn($set, field), false);
        } else if (!Object.hasOwn(task, field)) {
          assert.equal(Object.hasOwn($set, field) || Object.hasOwn($unset, field), false);
        }
      }
      if (!Object.hasOwn(task, 'trackCompletion')) {
        assert.equal(Object.hasOwn($set, 'trackCompletion'), false);
        assert.equal(Object.hasOwn($unset, 'trackCompletion'), false);
      }
      if (set.date === null) assert.deepEqual([$set.beginDate, $set.endDate, $unset.beginDate, $unset.endDate], [undefined, undefined, 1, 1]);
    });
  }
}

for (const [method, path] of [['POST', '/tasks'], ['POST', '/tasks/batch'], ['PUT', '/tasks/task-2']]) {
  for (const [name, change, accepted] of [
    ['a tick', { completedAt: '2026-05-21T10:00:00.000Z' }, true],
    ['one more day', { endDate: '2026-05-21' }, false],
    ['another late day', { date: '2026-05-21', endDate: '2026-05-21' }, false],
    ['a zoned rename', { title: 'New', timeZone: 'America/Vancouver', startTime: '22:00' }, true],
    ['a zoned note and parent', { description: 'Note', parentId: 'p', timeZone: 'America/Toronto' }, true],
    ['another early deadline', { deadline: '2026-05-11' }, false],
  ]) {
    test(`${method} ${path} on a task saved after its deadline: ${name}`, async () => {
      const writes = stubTaskWrites();
      const filters = [];
      Task.find = async filter => {
        filters.push(filter);
        return [{ id: 'task-2', date: '2026-05-20', deadline: '2026-05-10' }];
      };
      const result = await writeTask(method, path, { type: 'ONCE', date: '2026-05-20', endDate: '2026-05-20', deadline: '2026-05-10', ...change });
      assert.equal(result.statusCode < 300, accepted);
      assert.equal(writes.length > 0, accepted);
      assert.equal(filters[0].userId, 'user-1');
      assert.equal(Object.hasOwn(filters[0], 'deletedAt'), false);
    });
  }
}

for (const broken of [null, { id: { $ne: null }, title: 'B' }]) {
  test(`a batch with a late task and ${JSON.stringify(broken)} is refused as invalid`, async () => {
    const writes = stubTaskWrites();
    let asked;
    Task.find = async filter => { asked = filter.id.$in; return []; };
    const result = await invokeApp(app, '/tasks/batch', { method: 'POST', headers: { Authorization: 'Bearer token' },
      body: { tasks: [{ id: 'a', title: 'A', type: 'ONCE', date: '2026-05-20', deadline: '2026-05-10' }, broken] } });
    assert.equal(result.statusCode, 400);
    assert.deepEqual(asked, ['a']);
    assert.deepEqual(writes, []);
  });
}

test('PUT checks the parent against the address', async () => {
  const writes = stubTaskWrites();
  const result = await writeTask('PUT', '/tasks/task-2', { id: 'different', parentId: 'task-2' });
  assert.equal(result.statusCode, 400);
  assert.deepEqual(writes, []);
});

test('the task model keeps optional deadline and parent fields', () => {
  for (const field of ['deadline', 'parentId', 'timeMode', 'timeZone']) {
    assert.equal(new Task({ [field]: 'x' }).toObject()[field], 'x');
    assert.equal(Object.hasOwn(new Task().toObject(), field), false);
  }
});

test('behavior: the task model keeps a horizon and a cleared date', () => {
  const task = new Task({ id: 'task-2', title: 'Learn to sail', type: 'ONCE', date: null, horizon: 'DIRECTION' });
  assert.equal(task.horizon, 'DIRECTION');
  assert.equal(task.date, null);
  assert.equal(new Task({ id: 'task-3', title: 'Old task' }).horizon, undefined);
});

test('behavior: PUT leaves a soft-deleted task deleted', async () => {
  jwt.verify = (_, __, callback) => callback(null, { userId: 'user-1' });
  Task.deleteMany = async () => ({ deletedCount: 0 });
  const saved = { id: 'deleted', userId: 'user-1', deletedAt: '2026-12-22' };
  Task.findOneAndUpdate = async (filter, update) =>
    Object.entries(filter).every(([key, value]) => saved[key] === value)
      ? Object.assign(saved, update.$set) : null;
  const result = await invokeApp(app, '/tasks/deleted', {
    method: 'PUT', headers: { Authorization: 'Bearer token' },
    body: { id: 'deleted', ...onceSchedule, deletedAt: null },
  });
  assert.equal(result.statusCode, 404);
  assert.deepEqual(result.json, { error: 'Task not found' });
  assert.equal(saved.deletedAt, '2026-12-22');
});

test('behavior: PUT for an unknown task returns 404 without upserting', async () => {
  jwt.verify = (_, __, callback) => callback(null, { userId: 'user-1' });
  Task.deleteMany = async () => ({ deletedCount: 0 });
  let write;
  Task.findOneAndUpdate = async (filter, update, options) => {
    write = { filter, options };
    return null;
  };
  const result = await invokeApp(app, '/tasks/missing', {
    method: 'PUT',
    headers: { Authorization: 'Bearer token' },
    body: { id: 'missing', title: 'Meeting', ...onceSchedule },
  });
  assert.equal(result.statusCode, 404);
  assert.deepEqual(result.json, { error: 'Task not found' });
  assert.deepEqual(write.filter, { id: 'missing', userId: 'user-1', automatic: true, deletedAt: { $ne: null }, updatedAt: { $lte: write.filter.updatedAt.$lte } });
  assert.ok(write.filter.updatedAt.$lte instanceof Date);
  assert.ok(!write.options.upsert);
});

test('behavior: normalizeTaskWritePayload maps legacy done state to completedAt for one-time tasks', () => {
  const taskPayload = normalizeTaskWritePayload({
    id: 'task-legacy',
    title: 'Legacy completed task',
    type: 'ONCE',
    done: true,
    createdAt: '2026-04-20T09:00:00.000Z',
    updatedAt: '2026-04-22T10:00:00.000Z',
  }, 'user-1');

  assert.deepEqual(taskPayload, {
    id: 'task-legacy',
    title: 'Legacy completed task',
    type: 'ONCE',
    createdAt: '2026-04-20T09:00:00.000Z',
    updatedAt: '2026-04-22T10:00:00.000Z',
    userId: 'user-1',
    completedAt: '2026-04-22T10:00:00.000Z',
  });
});

test('behavior: normalizeTaskWritePayload strips legacy one-time task fields', () => {
  const taskPayload = normalizeTaskWritePayload({
    id: 'task-range',
    title: 'Conference',
    type: 'ONCE',
    beginDate: '2026-05-01',
    endDate: '2026-05-03',
    weekday: 5,
    createdAt: '2026-05-01T09:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    recurrence: { frequency: 'NONE', interval: 1, until: null },
    occurrenceOverrides: {},
    done: false,
  }, 'user-1');

  assert.deepEqual(taskPayload, {
    id: 'task-range',
    title: 'Conference',
    type: 'ONCE',
    endDate: '2026-05-03',
    createdAt: '2026-05-01T09:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    userId: 'user-1',
    completedAt: null,
  });

  for (const endDate of ['2026-05-01', '2026-05-02', undefined]) {
    const normalized = normalizeTaskWritePayload({
      type: 'ONCE', date: '2026-05-02', beginDate: '2026-04-29', endDate,
    }, 'user-1');
    assert.equal(Object.hasOwn(normalized, 'endDate'), false);
  }
});

test('behavior: normalizeTaskWritePayload strips legacy recurring task fields', () => {
  const taskPayload = normalizeTaskWritePayload({
    id: 'task-recurring',
    title: 'Class',
    type: 'RECURRING',
    beginDate: '2026-05-01',
    date: '2026-05-01',
    weekday: 5,
    done: true,
    createdAt: '2026-05-01T09:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    recurrence: { frequency: 'WEEKLY', interval: 1, weekdays: [5], until: null },
  }, 'user-1');

  assert.deepEqual(taskPayload, {
    id: 'task-recurring',
    title: 'Class',
    type: 'RECURRING',
    beginDate: '2026-05-01',
    createdAt: '2026-05-01T09:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    recurrence: { frequency: 'WEEKLY', interval: 1, weekdays: [5], until: null },
    userId: 'user-1',
    completedAt: null,
  });
});

test('behavior: task fetch excludes soft-deleted tasks for the authenticated user', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });
  Task.deleteMany = async () => ({ deletedCount: 0 });

  const taskRows = [
    { id: 'task-deleted', title: 'Archived task', type: 'ONCE', date: '2026-04-20', userId: 'user-1', deletedAt: '2026-04-21T10:00:00.000Z' },
    { id: 'task-active', title: 'Active task', type: 'ONCE', date: '2026-04-21', userId: 'user-1', deletedAt: null },
    { id: 'other-user-task', title: 'Other task', type: 'ONCE', date: '2026-04-21', userId: 'user-2', deletedAt: null },
  ];

  Task.find = async (filter) => taskRows
    .filter((task) => task.userId === filter.userId && task.deletedAt === filter.deletedAt)
    .map(({ userId, ...task }) => task);

  const result = await invokeApp(app, '/tasks', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, [
    { id: 'task-active', title: 'Active task', type: 'ONCE', date: '2026-04-21', deletedAt: null },
  ]);
});

test('behavior: task fetch still returns non-deleted tasks for the authenticated user', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.find = async (filter) => [
    { id: 'task-active', title: 'Active task', type: 'ONCE', date: '2026-04-21', deletedAt: filter.deletedAt },
  ];

  const result = await invokeApp(app, '/tasks', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, [
    { id: 'task-active', title: 'Active task', type: 'ONCE', date: '2026-04-21', deletedAt: null },
  ]);
});

test('behavior: authenticated reminder fetch returns the current user reminders', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });
  let cleanupFilter;
  Reminder.deleteMany = async (filter) => {
    cleanupFilter = filter;
    return { deletedCount: 1 };
  };
  Reminder.find = async () => ([
    {
      id: 'reminder-1',
      title: 'Follow up',
      done: false,
    },
  ]);

  const result = await invokeApp(app, '/reminders', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(cleanupFilter, {
    userId: 'user-1',
    done: true,
    updatedAt: { $lt: cleanupFilter.updatedAt.$lt },
  });
  assert.deepEqual(result.json, [
    {
      id: 'reminder-1',
      title: 'Follow up',
      done: false,
    },
  ]);
});

test('behavior: authenticated notification public-key fetch returns the configured VAPID public key', async () => {
  process.env.VAPID_PUBLIC_KEY = 'public-test-key';
  process.env.VAPID_PRIVATE_KEY = 'private-test-key';
  jwt.verify = (token, secret, callback) =>
    callback(null, { userId: 'user-1', username: 'tom', role: 'USER' });

  const result = await invokeApp(app, '/notifications/public-key', {
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { publicKey: 'public-test-key' });
});

function subscriptionStore(t, accounts) {
  jwt.verify = (token, secret, callback) => callback(null, { userId: token });
  User.findOne = async () => ({ pushSubscriptions: structuredClone(accounts.current) });
  User.updateOne = async (filter, update) => {
    const rows = accounts[filter._id];
    if (!rows) return { matchedCount: 0 };
    const endpoint = filter['pushSubscriptions.endpoint'];
    if (update.$push) {
      if (rows.some(row => row.endpoint === endpoint.$ne)) return { matchedCount: 0 };
      rows.push(update.$push.pushSubscriptions);
    } else {
      const row = rows.find(item => item.endpoint === endpoint);
      if (!row) return { matchedCount: 0 };
      for (const [key, value] of Object.entries(update.$set)) {
        row[key.replace('pushSubscriptions.$.', '')] = value;
      }
    }
    return { matchedCount: 1 };
  };
  t.mock.method(User, 'updateMany', async (filter, { $pull }) => {
    assert.equal(typeof filter['pushSubscriptions.endpoint'], 'string');
    for (const id of Object.keys(accounts)) {
      if (id !== filter._id?.$ne && (typeof filter._id !== 'string' || id === filter._id)) {
        accounts[id] = accounts[id].filter(row => row.endpoint !== $pull.pushSubscriptions.endpoint);
      }
    }
  });
  return (endpoint, method = 'POST', user = 'current') => invokeApp(app, '/notifications/subscriptions', {
    method, headers: { Authorization: 'Bearer ' + user },
    body: { endpoint, keys: { auth: 'auth', p256dh: 'key' }, locale: 'zh', userAgent: 'phone' },
  });
}

test('subscription refresh preserves creation and history and takes over the device', async t => {
  const history = [{ id: 'sent', firedAt: 'yesterday' }];
  const accounts = {
    current: [{ endpoint: 'phone', createdAt: 'then', notificationHistory: history, locale: 'en' }],
    previous: [{ endpoint: 'phone' }, { endpoint: 'tablet' }],
  };
  const save = subscriptionStore(t, accounts);
  assert.equal((await save('phone')).statusCode, 200);
  assert.deepEqual(accounts.current, [{
    endpoint: 'phone', createdAt: 'then', notificationHistory: history, locale: 'zh',
    timezone: 'UTC', keys: { auth: 'auth', p256dh: 'key' }, expirationTime: null,
    userAgent: 'phone', updatedAt: accounts.current[0].updatedAt,
  }]);
  assert.ok(accounts.current[0].updatedAt);
  assert.deepEqual(accounts.previous, [{ endpoint: 'tablet' }]);
});

test('simultaneous saves keep both devices and only one copy of each', async t => {
  const accounts = { current: [] };
  const save = subscriptionStore(t, accounts);
  const results = await Promise.all([save('phone'), save('tablet'), save('phone')]);
  assert.deepEqual(results.map(result => result.statusCode), [200, 200, 200]);
  assert.deepEqual(accounts.current.map(row => row.endpoint).sort(), ['phone', 'tablet']);
  for (const row of accounts.current) {
    assert.ok(row.createdAt);
    assert.deepEqual(row.notificationHistory, []);
  }
});

test('simultaneous registrations on different accounts leave the last account subscribed', async t => {
  const accounts = { current: [], other: [] };
  const save = subscriptionStore(t, accounts);
  const update = User.updateOne;
  User.updateOne = async (...args) => {
    const result = await update(...args);
    await new Promise(resolve => setImmediate(resolve));
    return result;
  };
  const results = await Promise.all([save('phone'), save('phone', 'POST', 'other')]);
  assert.deepEqual(results.map(result => result.statusCode), [200, 200]);
  assert.deepEqual(accounts.current, []);
  assert.deepEqual(accounts.other.map(row => row.endpoint), ['phone']);
});

test('deleting an endpoint removes it across accounts and is idempotent', async t => {
  const accounts = { current: [{ endpoint: 'phone' }], other: [{ endpoint: 'phone' }, { endpoint: 'tablet' }] };
  const request = subscriptionStore(t, accounts);
  for (let i = 0; i < 2; i++) assert.equal((await request('phone', 'DELETE')).statusCode, 200);
  assert.deepEqual(accounts, { current: [], other: [{ endpoint: 'tablet' }] });
});

test('an endpoint that is not text never becomes a query', async t => {
  const accounts = { current: [{ endpoint: 'phone' }], other: [{ endpoint: 'tablet' }] };
  const request = subscriptionStore(t, accounts);
  for (const endpoint of [{ $ne: 'none' }, ['phone', 'tablet']]) {
    assert.equal((await request(endpoint, 'DELETE')).statusCode, 200);
  }
  assert.deepEqual(accounts, { current: [{ endpoint: 'phone' }], other: [{ endpoint: 'tablet' }] });
});

test('a missing account cannot take over a device', async t => {
  const accounts = { other: [{ endpoint: 'phone' }] };
  const save = subscriptionStore(t, accounts);
  assert.equal((await save('phone')).statusCode, 404);
  assert.deepEqual(accounts.other, [{ endpoint: 'phone' }]);
});

test('a request that waits behind a failed one still runs', async t => {
  const accounts = { current: [] };
  const save = subscriptionStore(t, accounts);
  const update = User.updateOne;
  let calls = 0;
  User.updateOne = async (...args) => {
    if (++calls === 1) throw new Error('database');
    return update(...args);
  };
  const results = await Promise.all([save('phone'), save('phone')]);
  assert.deepEqual(results.map(result => result.statusCode), [500, 200]);
  assert.deepEqual(accounts.current.map(row => row.endpoint), ['phone']);
});

function reminderStore(t, rows, unique = false) {
  t.mock.method(jwt, 'verify', (_, __, callback) => callback(null, { userId: 'user-1' }));
  t.mock.method(Reminder, 'deleteMany', async () => ({}));
  const find = ({ id, userId }) => rows.find(row => row.id === id && row.userId === userId);
  t.mock.method(Reminder, 'exists', async filter => Boolean(find(filter)));
  t.mock.method(Reminder, 'create', async value => {
    if (unique && find(value)) throw Object.assign(new Error(), { code: 11000 });
    rows.push(value);
  });
  t.mock.method(Reminder, 'updateOne', async (filter, { $set }, options) => {
    assert.equal(options.runValidators, true);
    assert.ok(!options.upsert);
    const row = find(filter);
    if ($set.emergency === 'bad') throw Object.assign(new Error(), { name: 'CastError' });
    if (!$set.title || $set.title === 'invalid') throw Object.assign(new Error(), { name: 'ValidationError' });
    const matches = row && filter.$or.some(({ updatedAt }) =>
      updatedAt === null ? row.updatedAt == null :
        row.updatedAt <= updatedAt.$lte || row.updatedAt > updatedAt.$gt);
    if (matches) Object.assign(row, $set);
    return { matchedCount: matches ? 1 : 0 };
  });
  return (body, method = 'POST') => invokeApp(app, method === 'POST' ? '/reminders' : '/reminders/r', {
    method, headers: { Authorization: 'Bearer token' }, body: { id: 'r', title: 'New', ...body },
  });
}

const early = '2020-01-01T00:00:00.000Z';
const late = '2021-01-01T00:00:00.000Z';
const future = '2999-01-01T00:00:00.000Z';

for (const method of ['POST', 'PUT']) {
  test(method + ' compares reminder times within the account and replaces the whole reminder', async t => {
    const other = { id: 'r', userId: 'other', title: 'Private' };
    const rows = [other];
    const save = reminderStore(t, rows);
    assert.equal((await save({}, 'PUT')).statusCode, 404);
    assert.equal((await save({ updatedAt: '2020-01-01T01:00:00+01:00', userId: 'other', _id: 'x', __v: 2 })).statusCode, 201);
    const row = rows[1];
    assert.equal(row.updatedAt, early);
    assert.equal(row.userId, 'user-1');
    assert.equal(row._id, undefined);
    assert.equal(row.__v, undefined);
    for (const updatedAt of [early, late]) {
      assert.equal((await save({ updatedAt, title: updatedAt, done: true }, method)).statusCode, 200);
      assert.equal(row.title, updatedAt);
    }
    const stale = await save({ updatedAt: early }, method);
    assert.equal(stale.statusCode, 200);
    assert.deepEqual(stale.json, { message: 'Changed later', stored: false });
    assert.equal(row.title, late);
    assert.equal(rows.length, 2);
    assert.equal(other.title, 'Private');
    for (const time of [undefined, future]) {
      row.updatedAt = time;
      await save({ updatedAt: early }, method);
      assert.equal(row.updatedAt, early);
      assert.equal(row.done, false);
    }
    for (const updatedAt of [undefined, 'bad', future]) {
      row.updatedAt = early;
      const start = new Date().toISOString();
      await save({ updatedAt }, method);
      assert.ok(row.updatedAt >= start && row.updatedAt <= new Date().toISOString());
    }
  });

  test(method + ' rejects invalid reminder fields', async t => {
    const save = reminderStore(t, []);
    for (const body of [{ id: 1 }, { id: ' ' }, { id: null }, { title: '' }, { title: 'invalid' }, { emergency: 'bad' }]) {
      const result = await save(body, method);
      assert.equal(result.statusCode, 400);
      assert.ok(result.json.error);
    }
  });
}

for (const times of [[early, late], [late, early]]) {
  test('concurrent reminder creation starting with ' + times[0], async t => {
    const rows = [];
    const save = reminderStore(t, rows, true);
    Reminder.exists.mock.mockImplementation(async () => false);
    const results = await Promise.all(times.map(updatedAt => save({ updatedAt, title: updatedAt })));
    assert.equal(Reminder.create.mock.callCount(), 2);
    assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 201]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, late);
  });
}

test('behavior: reminder delete removes one reminder for the authenticated user', async () => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1', username: 'tom' });

  let deleteFilter;
  Reminder.findOneAndDelete = async (filter) => {
    deleteFilter = filter;
    return { id: 'reminder-2' };
  };

  const result = await invokeApp(app, '/reminders/reminder-2', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer token' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { message: 'Deleted' });
  assert.deepEqual(deleteFilter, { id: 'reminder-2', userId: 'user-1' });
});

test('behavior: subscription saves validate the time zone and default to UTC', async t => {
  jwt.verify = (token, secret, callback) => callback(null, { userId: 'user-1' });
  User.findOne = async () => ({ pushSubscriptions: [] });
  const zones = [];
  t.mock.method(User, 'updateMany', async () => ({}));
  User.updateOne = async (filter, { $push }) => {
    zones.push($push.pushSubscriptions.timezone);
    return { matchedCount: 1 };
  };
  for (const timezone of ['unavailable', 'America/Vancouver', 'Asia/Shanghai', 'us/pacific', undefined]) {
    const result = await invokeApp(app, '/notifications/subscriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: { endpoint: 'https://push.example/sub', keys: { auth: 'auth', p256dh: 'key' }, timezone },
    });
    if (timezone === 'unavailable') {
      assert.equal(result.statusCode, 400);
      assert.deepEqual(result.json, { error: 'Invalid time zone' });
    } else {
      assert.equal(result.statusCode, 200);
    }
  }
  assert.deepEqual(zones, ['America/Vancouver', 'Asia/Shanghai', 'America/Los_Angeles', 'UTC']);
});

test('the task model persists explicit completion settings and leaves old tasks undecided', () => {
  for (const value of [true, false, null]) {
    assert.equal(new Task({ trackCompletion: value }).toObject().trackCompletion, value);
  }
  assert.equal(Object.hasOwn(new Task().toObject(), 'trackCompletion'), false);
});

test('a missing start on create and a partial change to an untimed task cannot store reminders', async t => {
  t.mock.method(Task, 'findOne', async () => ({ startTime: '' }));
  for (const [method, path] of writeRoutes) {
    const writes = stubTaskWrites();
    const result = await writeTask(method, path, { notifyBefore: 0, occurrenceOverrides: {
      '2026-04-20': { notifyBefore: 15 }, '2026-04-21': { startTime: '08:00', notifyBefore: 30 },
    } });
    assert.ok(result.statusCode < 300);
    const { $set } = writes.at(-1);
    assert.equal($set.notifyBefore, null);
    assert.equal($set.occurrenceOverrides['2026-04-20'].notifyBefore, undefined);
    assert.equal($set.occurrenceOverrides['2026-04-21'].notifyBefore, 30);
  }
});

test('a partial reminder edit uses the existing time, and removing it clears inherited-time day choices', async t => {
  const writes = stubTaskWrites();
  t.mock.method(Task, 'findOne', async () => ({ startTime: '09:00', occurrenceOverrides: new Map([
    ['2026-04-20', { notifyBefore: 0 }], ['2026-04-21', { startTime: '08:00', notifyBefore: 30 }],
  ]) }));
  await writeTask('PUT', '/tasks/task-2', { notifyBefore: 0 });
  assert.equal(writes.at(-1).$set.notifyBefore, 0);
  await writeTask('PUT', '/tasks/task-2', { startTime: '' });
  assert.equal(writes.at(-1).$unset['occurrenceOverrides.2026-04-20.notifyBefore'], 1);
  assert.equal(writes.at(-1).$unset['occurrenceOverrides.2026-04-21.notifyBefore'], undefined);
});

test('deadline choice requires a one-time deadline, including partial edits', async t => {
  const writes = stubTaskWrites();
  t.mock.method(Task, 'findOne', async () => ({ type: 'ONCE', deadline: '2027-01-01' }));
  assert.equal(new Task({ deadlineNotice: 7 }).deadlineNotice, 7);
  await writeTask('PUT', '/tasks/task-2', { deadlineNotice: 3 });
  assert.equal(writes.at(-1).$set.deadlineNotice, 3);
  for (const fields of [{ deadline: null }, { type: 'RECURRING', beginDate: '2026-01-10', deadlineNotice: 7 }]) {
    await writeTask('PUT', '/tasks/task-2', fields);
    assert.equal(writes.at(-1).$unset.deadlineNotice, 1);
  }
});
