// INPUT: email preference, reset, and broadcast API requests
// OUTPUT: behavior coverage for email-related account routes
// EFFECT: Verifies validation, privacy-preserving reset behavior, and admin authorization
const test = require('node:test');
const assert = require('node:assert/strict');

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const emailService = require('../emailService');
const { app } = require('../server');
const { invokeApp } = require('./helpers/http');

const originals = {
  jwt: {
    verify: jwt.verify,
  },
  user: {
    updateOne: User.updateOne,
    findOne: User.findOne,
    find: User.find,
  },
  emailService: {
    isEmailConfigured: emailService.isEmailConfigured,
    sendEmail: emailService.sendEmail,
  },
};

function authHeaders(role = 'USER', profile = {}) {
  jwt.verify = (token, secret, callback) => callback(null, {
    userId: 'user-1',
    username: 'tom',
    role,
  });
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: 'tom', role, ...profile }));
  return { authorization: 'Bearer test-token' };
}

function resetStubs() {
  jwt.verify = originals.jwt.verify;
  User.updateOne = originals.user.updateOne;
  User.findOne = originals.user.findOne;
  User.find = originals.user.find;
  emailService.isEmailConfigured = originals.emailService.isEmailConfigured;
  emailService.sendEmail = originals.emailService.sendEmail;
}

test.afterEach(() => {
  resetStubs();
});

test('behavior: PUT /user/email with valid email returns 200', async () => {
  let update;
  User.updateOne = async (filter, payload) => {
    update = { filter, payload };
    return { matchedCount: 1 };
  };

  const result = await invokeApp(app, '/user/email', {
    method: 'PUT',
    headers: authHeaders('USER', { email: 'tom@example.com' }),
    body: { email: 'tom@example.com', emailNotifications: true },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { message: 'Email preferences updated' });
  assert.deepEqual(update.payload.$set, { email: 'tom@example.com', emailNotifications: true });
});

test('behavior: PUT /user/email with invalid format returns 400', async () => {
  const result = await invokeApp(app, '/user/email', {
    method: 'PUT',
    headers: authHeaders(),
    body: { email: 'bad-email', emailNotifications: true },
  });

  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.json, { error: 'Invalid email' });
});

test('behavior: PUT /user/email with empty string sets email to null', async () => {
  let update;
  User.updateOne = async (filter, payload) => {
    update = payload.$set;
    return { matchedCount: 1 };
  };

  const result = await invokeApp(app, '/user/email', {
    method: 'PUT',
    headers: authHeaders(),
    body: { email: '', emailNotifications: true },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(update, { email: null, emailNotifications: false });
});

test('switching only notifications leaves the saved email unchanged without a password', async () => {
  const email = 'tom@example.com';
  let update;
  User.updateOne = async (filter, payload) => {
    update = payload;
    return { matchedCount: 1 };
  };
  const result = await invokeApp(app, '/user/email', {
    method: 'PUT', headers: authHeaders('USER', { email }), body: { emailNotifications: false },
  });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(update, { $set: { email, emailNotifications: false } });
});

for (const email of ['next@example.com', '']) {
  test('changing the email to "' + email + '" requires the current password', async () => {
    const profile = { email: 'old@example.com', password: await bcrypt.hash('correct', 4) };
    const headers = authHeaders('USER', profile);
    const writes = [];
    User.updateOne = async (filter, update) => {
      writes.push({ filter, update });
      return { matchedCount: 1 };
    };
    for (const [currentPassword, error] of [
      [undefined, 'Current password is required to change the email address'],
      ['wrong', 'Invalid current password'],
      ['correct', undefined],
    ]) {
      const result = await invokeApp(app, '/user/email', {
        method: 'PUT', headers, body: { email, currentPassword, emailNotifications: true },
      });
      assert.equal(result.statusCode, error ? 400 : 200);
      if (error) assert.deepEqual(result.json, { error });
      assert.equal(writes.length, error ? 0 : 1);
    }
    assert.deepEqual(writes[0].filter, { _id: 'user-1', email: profile.email, sessionKey: null });
    assert.deepEqual(writes[0].update.$set, {
      email: email || null, emailNotifications: !!email, passwordResetToken: null, passwordResetExpiry: null,
    });
  });
}

test('email preferences cannot overwrite a concurrent email or session change', async () => {
  const headers = { authorization: 'Bearer ' + jwt.sign({ userId: 'user-1', sessionKey: 'original' }, process.env.JWT_SECRET) };
  const email = 'old@example.com';
  User.findById.mock.mockImplementation(async id => ({ _id: id, username: 'tom', email, sessionKey: 'original' }));
  let filter;
  User.updateOne = async query => {
    filter = query;
    return { matchedCount: 0 };
  };
  const result = await invokeApp(app, '/user/email', {
    method: 'PUT', headers, body: { email, emailNotifications: false },
  });
  assert.deepEqual(filter, { _id: 'user-1', email, sessionKey: 'original' });
  assert.equal(result.statusCode, 409);
});

test('behavior: POST /auth/forgot-password always returns 200 when user is not found', async () => {
  emailService.isEmailConfigured = () => true;
  User.findOne = async () => null;

  const result = await invokeApp(app, '/auth/forgot-password', {
    method: 'POST',
    body: { email: 'missing@example.com' },
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json, { message: 'If that email is registered, a reset link has been sent.' });
});

for (const changed of [true, false]) {
  test(`forgot-password only saves and mails a reset for the same address, changed = ${changed}`, async () => {
    const email = 'tom@example.com';
    const account = { _id: 'user-1', email };
    const mails = [];
    emailService.isEmailConfigured = () => true;
    emailService.sendEmail = async mail => mails.push(mail);
    User.findOne = async () => {
      const user = { ...account, async save() { Object.assign(account, this); } };
      if (changed) account.email = 'new@example.com';
      return user;
    };
    User.updateOne = async (filter, update) => {
      assert.deepEqual(filter, { _id: account._id, email });
      if (filter.email !== account.email) return { matchedCount: 0 };
      Object.assign(account, update.$set);
      return { matchedCount: 1 };
    };

    const result = await invokeApp(app, '/auth/forgot-password', { method: 'POST', body: { email } });
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.json, { message: 'If that email is registered, a reset link has been sent.' });
    assert.deepEqual(mails.map(mail => mail.to), changed ? [] : [email]);
    assert.equal(Boolean(account.passwordResetToken), !changed);
    assert.equal(account.passwordResetExpiry > Date.now(), !changed);
  });
}

test('behavior: POST /auth/reset-password with expired token returns 400', async () => {
  User.findOne = async () => ({
    email: 'tom@example.com',
    passwordResetToken: 'hashed-token',
    passwordResetExpiry: new Date(Date.now() - 1000),
  });

  const result = await invokeApp(app, '/auth/reset-password', {
    method: 'POST',
    body: { email: 'tom@example.com', token: 'token', newPassword: 'new-password' },
  });

  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.json, { error: 'Invalid or expired reset token' });
});

test('behavior: POST /admin/email-broadcast as non-admin returns 403', async () => {
  const result = await invokeApp(app, '/admin/email-broadcast', {
    method: 'POST',
    headers: authHeaders('USER'),
    body: { subject: 'Update', html: '<p>Hello</p>' },
  });

  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.json, { error: 'Admin access required' });
});
