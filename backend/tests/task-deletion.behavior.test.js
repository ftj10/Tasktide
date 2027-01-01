// INPUT: task routes on a small in-memory task collection with a unique id per user
// OUTPUT: behavior coverage for deleting, saving over a deleted task, and undoing a deletion
// EFFECT: Verifies that a deletion is never extended and that only a newer or named save brings a task back
const sift = require('sift');
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { app } = require('../server');
const Task = require('../models/Task');
const { invokeApp } = require('./helpers/http');

const methods = ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteMany', 'find', 'exists'];
const originals = Object.fromEntries(methods.map(name => [name, Task[name]]));
const verify = jwt.verify;
const minutes = n => new Date(Date.now() + n * 60_000);
let docs, beforeInsert;

test.beforeEach(() => {
  docs = [];
  beforeInsert = undefined;
  jwt.verify = (_, __, callback) => callback(null, { userId: 'user-1' });
  const matching = filter => docs.filter(sift(filter));
  const apply = (doc, update) => {
    Object.assign(doc, update.$set);
    for (const field of Object.keys(update.$unset ?? {})) delete doc[field];
    return doc;
  };
  Task.updateOne = async (filter, update, options = {}) => {
    const [doc] = matching(filter);
    if (doc) return apply(doc, update) && { matchedCount: 1, upsertedCount: 0 };
    if (!options.upsert) return { matchedCount: 0, upsertedCount: 0 };
    beforeInsert?.();
    if (docs.some(item => item.id === filter.id && item.userId === filter.userId)) {
      throw Object.assign(new Error('duplicate key'), { code: 11000 });
    }
    docs.push(apply({ deletedAt: null }, update));
    return { matchedCount: 0, upsertedCount: 1 };
  };
  Task.updateMany = async (filter, update) => {
    const found = matching(filter);
    found.forEach(doc => apply(doc, update));
    return { modifiedCount: found.length };
  };
  Task.findOneAndUpdate = async (filter, update) => {
    const [doc] = matching(filter);
    return doc ? { ...apply(doc, update) } : null;
  };
  Task.deleteMany = async () => ({ deletedCount: 0 });
  Task.find = async filter => matching(filter);
  Task.exists = async filter => matching(filter)[0] ?? null;
});

test.afterEach(() => {
  Object.assign(Task, originals);
  jwt.verify = verify;
});

const call = (method, path, body) => invokeApp(app, path, { method, headers: { Authorization: 'Bearer token' }, ...(body && { body }) });
const stored = (fields = {}) => ({ id: 'a', userId: 'user-1', title: 'Old', type: 'ONCE', deletedAt: null, ...fields });
const incoming = (fields = {}) => ({ id: 'a', title: 'New', type: 'ONCE', updatedAt: minutes(-30).toISOString(), ...fields });

test('deleting stores the time and the shared id, and only once', async () => {
  docs.push(stored(), stored({ userId: 'user-2' }));
  assert.equal((await call('DELETE', '/tasks/a?deletion=group-1')).statusCode, 200);
  const { deletedAt, deletionId } = docs[0];
  assert.ok(deletedAt instanceof Date);
  assert.equal(deletionId, 'group-1');
  const again = await call('DELETE', '/tasks/a?deletion=group-2');
  assert.deepEqual([again.statusCode, docs[0].deletedAt, docs[0].deletionId], [200, deletedAt, 'group-1']);
  assert.equal(docs[1].deletedAt, null);
  assert.equal((await call('DELETE', '/tasks/unknown')).statusCode, 404);
});

for (const query of ['', '?deletion=', '?deletion=a%20b', '?deletion=' + 'x'.repeat(65), '?deletion=a&deletion=b', '?deletion[$ne]=a']) {
  test(`deleting with "${query.slice(0, 20)}" gets an id from the server`, async () => {
    docs.push(stored(), stored({ id: 'b', syllabusImportBatchId: 's' }));
    await call('DELETE', '/tasks/a' + query);
    await call('DELETE', '/tasks/batch/s' + query);
    for (const { deletionId } of docs) assert.match(deletionId, /^[0-9a-f-]{36}$/);
    assert.notEqual(docs[0].deletionId, docs[1].deletionId);
  });
}

test('deleting a syllabus again counts and changes only what is not deleted yet', async () => {
  const deletedAt = minutes(-50);
  docs.push(...['a', 'b'].map(id => stored({ id, syllabusImportBatchId: 's' })),
    stored({ id: 'c', syllabusImportBatchId: 's', deletedAt, deletionId: 'before' }));
  assert.deepEqual((await call('DELETE', '/tasks/batch/s?deletion=now')).json, { deleted: 2 });
  assert.deepEqual(docs.map(doc => doc.deletionId), ['now', 'now', 'before']);
  assert.equal(docs[2].deletedAt, deletedAt);
  assert.deepEqual((await call('DELETE', '/tasks/batch/s?deletion=later')).json, { deleted: 0 });
});

const routes = [
  ['/tasks', task => task],
  ['/tasks/batch', task => ({ tasks: [task, incoming({ id: 'other' })] })],
];
for (const [path, body] of routes) {
  test(`POST ${path} leaves a task alone that was deleted later`, async () => {
    const before = stored({ deletedAt: minutes(-10), deletionId: 'x', location: 'Lab' });
    docs.push({ ...before });
    const result = await call('POST', path, body(incoming()));
    assert.ok(result.statusCode < 300);
    assert.equal(result.json.stored, false);
    assert.deepEqual(docs[0], before);
    if (path === '/tasks/batch') assert.deepEqual([result.json.created, docs[1].id], [1, 'other']);
  });

  for (const [name, updatedAt] of [['newer', minutes(-5).toISOString()], ['missing', undefined], ['future', minutes(600).toISOString()]]) {
    test(`POST ${path} with a ${name} edit time brings a deleted task back as the new version`, async () => {
      const restoredAt = minutes(-100);
      docs.push(stored({ deletedAt: minutes(-10), deletionId: 'x', restoredAt, restoredBy: 'root', location: 'Lab',
        parentId: 'p', deadline: '2026-01-01', completedAt: minutes(-20) }));
      const result = await call('POST', path, body(incoming({ updatedAt })));
      assert.equal(Object.hasOwn(result.json, 'stored'), false);
      assert.equal(docs[0].title, 'New');
      assert.equal(docs[0].completedAt, null);
      assert.deepEqual([docs[0].restoredAt, docs[0].restoredBy], [restoredAt, 'root']);
      for (const field of ['deletedAt', 'deletionId', 'location', 'parentId', 'deadline']) {
        assert.equal(docs[0][field] ?? null, null, field);
      }
    });
  }

  test(`POST ${path} saves when the same task was created at the same moment`, async () => {
    beforeInsert = () => { beforeInsert = undefined; docs.push(stored()); };
    const result = await call('POST', path, body(incoming()));
    assert.equal(Object.hasOwn(result.json, 'stored'), false);
    assert.equal(docs.find(doc => doc.id === 'a').title, 'New');
  });

  test(`POST ${path} cannot set who deleted or restored a task`, async () => {
    await call('POST', path, body(incoming({ deletedAt: minutes(0), deletionId: 'mine', restoredAt: minutes(0), restoredBy: 'me' })));
    assert.equal(docs[0].deletedAt, null);
    for (const field of ['deletionId', 'restoredAt', 'restoredBy']) assert.equal(Object.hasOwn(docs[0], field), false);
  });
}

for (const [name, undo, saved] of [['its deletion', 'older,x', true], ['another deletion', 'y', false], ['nothing', '', false]]) {
  test(`a save with an old clock that names ${name} is ${saved ? 'kept' : 'ignored'}`, async () => {
    docs.push(stored({ deletedAt: minutes(-10), deletionId: 'x' }));
    const result = await call('POST', '/tasks?undo=' + undo, incoming());
    assert.equal(result.json.stored, saved ? undefined : false);
    assert.equal(docs[0].deletedAt == null, saved);
    docs[0] = stored({ deletedAt: minutes(-10), deletionId: 'x' });
    const batch = await call('POST', '/tasks/batch', { tasks: [incoming()], undo });
    assert.equal(batch.json.stored, saved ? undefined : false);
    assert.equal(docs[0].deletedAt == null, saved);
  });
}

test('an Undo cannot reach a task of another user', async () => {
  docs.push(stored({ userId: 'user-2', deletedAt: minutes(-10), deletionId: 'x' }));
  await call('POST', '/tasks?undo=x', incoming());
  assert.deepEqual(docs.map(doc => [doc.userId, doc.title]), [['user-2', 'Old'], ['user-1', 'New']]);
  assert.ok(docs[0].deletedAt);
});

test('Undo works for a task whose days lie after its deadline', async () => {
  const days = { date: '2026-05-20', deadline: '2026-05-10' };
  docs.push(stored({ ...days, deletedAt: minutes(-10), deletionId: 'x' }));
  assert.equal((await call('POST', '/tasks?undo=x', incoming(days))).statusCode, 200);
  assert.equal(docs[0].deletedAt ?? null, null);
});

test('PUT cannot set who deleted or restored a task', async () => {
  docs.push(stored());
  await call('PUT', '/tasks/a', incoming({ deletedAt: minutes(0), deletionId: 'mine', restoredAt: minutes(0), restoredBy: 'me' }));
  assert.deepEqual([docs[0].title, docs[0].deletedAt ?? null], ['New', null]);
  for (const field of ['deletionId', 'restoredAt', 'restoredBy']) assert.equal(Object.hasOwn(docs[0], field), false);
});

test('the task list does not ask for deletion and restore details', async () => {
  let projection;
  Task.find = async (_, fields) => { projection = fields; return []; };
  await call('GET', '/tasks');
  assert.deepEqual(projection, { _id: 0, __v: 0, userId: 0, deletedAt: 0, deletionId: 0, restoredAt: 0, restoredBy: 0, automatic: 0, cleanup: 0 });
});

test('an offline edit revives an automatic deletion only, and cannot set a warning or mark', async () => {
  docs.push(stored({ automatic: true, updatedAt: minutes(-60), deletedAt: minutes(-10), deletionId: 'auto' }));
  const edit = incoming({ cleanup: { confirmed: true }, automatic: true, cleanupAfter: '2020-01-01' });
  assert.equal((await call('PUT', '/tasks/a', edit)).statusCode, 200);
  assert.equal(docs[0].title, 'New');
  for (const field of ['automatic', 'cleanup', 'cleanupAfter', 'deletionId', 'deletedAt']) assert.ok(!docs[0][field]);
  docs[0].deletedAt = minutes(-10);
  assert.equal((await call('PUT', '/tasks/a', edit)).statusCode, 404);
});

test('automatic cleanup never lets an older edit replace a later version', async () => {
  for (const method of ['PUT', 'POST']) {
    docs = [stored({ updatedAt: minutes(-20), automatic: true, deletedAt: minutes(-10) })];
    await call(method, method === 'PUT' ? '/tasks/a' : '/tasks', incoming());
    assert.equal(docs[0].title, 'Old');
    assert.ok(docs[0].automatic);
  }
});

test('manual removal of a cleaned task prevents later offline revival', async () => {
  docs.push(stored({ automatic: true, updatedAt: minutes(-60), deletedAt: minutes(-10), deletionId: 'auto' }));
  await call('DELETE', '/tasks/a?deletion=manual');
  await call('PUT', '/tasks/a', incoming());
  assert.equal(docs[0].title, 'Old');
  assert.equal(docs[0].deletionId, 'manual');
  assert.ok(!docs[0].automatic);
});

test('old completed and legacy edits are protected from immediate expiry on recovery', async () => {
  const { getExpiredTaskFilter } = require('../taskRetention');
  const expired = sift(getExpiredTaskFilter());
  const edit = incoming({ completedAt: minutes(-60000), updatedAt: minutes(-60000) });
  docs.push(stored({ automatic: true, deletedAt: minutes(-10), updatedAt: minutes(-70000) }));
  await call('PUT', '/tasks/a', edit);
  assert.ok(docs[0].restoredAt);
  assert.equal(expired(docs[0]), false);
  let insert;
  Task.updateOne = async (filter, update) => { insert = update.$setOnInsert; return { upsertedCount: 1 }; };
  const response = await call('POST', '/tasks/recover-copy', { ...edit, id: 'copy', date: '2026-03-02', deadline: '2026-03-01' });
  assert.equal(response.json.id, 'copy');
  assert.ok(insert.restoredAt);
  assert.equal(expired(insert), false);
});

test('deleting an import also covers automatically removed tasks in the batch', async () => {
  docs.push(stored({ syllabusImportBatchId: 's', automatic: true, deletedAt: minutes(-10), updatedAt: minutes(-60) }));
  await call('DELETE', '/tasks/batch/s?deletion=manual');
  await call('PUT', '/tasks/a', incoming());
  assert.equal(docs[0].title, 'Old');
  assert.equal(docs[0].deletionId, 'manual');
});

for (const method of ['POST', 'PUT']) {
  test(method + ' keeps the newest offline edit across both revival orders', async () => {
    for (const order of [[-20, -30], [-30, -20]]) {
      docs = [stored({ automatic: true, deletedAt: minutes(-10), updatedAt: minutes(-60) })];
      for (const minute of order) {
        await call(method, method === 'PUT' ? '/tasks/a' : '/tasks', incoming({ title: String(minute), updatedAt: minutes(minute).toISOString() }));
        docs[0].updatedAt = new Date(docs[0].updatedAt);
      }
      assert.equal(docs[0].title, '-20');
    }
  });
}

test('a newer PUT survives a concurrent revival between its two writes', async () => {
  docs.push(stored({ updatedAt: minutes(-60), automatic: true, deletedAt: minutes(-10) }));
  const write = Task.findOneAndUpdate;
  let first = true;
  Task.findOneAndUpdate = async (...args) => {
    const result = await write(...args);
    if (first) {
      first = false;
      docs[0] = stored({ updatedAt: minutes(-40), title: 'Earlier' });
    }
    return result;
  };
  assert.equal((await call('PUT', '/tasks/a', incoming())).statusCode, 200);
  assert.equal(docs[0].title, 'New');
});
