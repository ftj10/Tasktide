// INPUT: task-retention helpers plus mocked task-model methods
// OUTPUT: behavior coverage for soft-delete retention cleanup
// EFFECT: Verifies completed tasks expire after 30 days and recurring completion markers are pruned in the background
const sift = require('sift');
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_TASK_RETENTION_INTERVAL_MS,
  TASK_RETENTION_DAYS,
  cleanupTaskRetention,
  getExpiredTaskFilter,
  getTaskRetentionCutoff,
  pruneExpiredOccurrenceOverrides,
  startTaskRetentionScheduler,
} = require('../taskRetention');

function recurringQuery(rows) {
  const cursor = {
    async *[Symbol.asyncIterator]() { yield* rows; },
    async close() {},
  };
  return {
    lean: () => ({
      cursor(options) {
        assert.equal(options?.batchSize, 1);
        return cursor;
      },
    }),
  };
}

function createRetentionTaskModel(tasks, overrides = []) {
  return {
    deleteMany: async (filter) => ({
      deletedCount: tasks.filter(sift(filter)).length,
    }),
    find: () => recurringQuery(overrides),
    updateOne: async () => ({ matchedCount: 1 }),
  };
}

test('behavior: getTaskRetentionCutoff returns a 30-day retention threshold', () => {
  const cutoffDate = getTaskRetentionCutoff(new Date('2026-04-27T12:00:00.000Z'));

  assert.equal(TASK_RETENTION_DAYS, 30);
  assert.equal(cutoffDate.toISOString(), '2026-03-28T12:00:00.000Z');
});

test('behavior: pruneExpiredOccurrenceOverrides removes entire expired override entries', () => {
  const cutoffDate = new Date('2026-03-28T12:00:00.000Z');

  const result = pruneExpiredOccurrenceOverrides({
    '2026-03-01': {
      deleted: true,
    },
    '2026-03-05': {
      title: 'Edited title',
      completedAt: '2026-03-05T09:00:00.000Z',
    },
    '2026-04-20': {
      completedAt: '2026-04-20T09:00:00.000Z',
    },
  }, cutoffDate);

  assert.equal(result.changed, true);
  assert.deepEqual(result.occurrenceOverrides, {
    '2026-04-20': {
      completedAt: '2026-04-20T09:00:00.000Z',
    },
  });
});

test('behavior: pruneExpiredOccurrenceOverrides keeps override entries inside the retention window', () => {
  const cutoffDate = new Date('2026-03-28T12:00:00.000Z');

  const result = pruneExpiredOccurrenceOverrides({
    '2026-03-28': {
      deleted: true,
    },
    '2026-04-20': {
      title: 'Edited title',
    },
  }, cutoffDate);

  assert.equal(result.changed, false);
  assert.deepEqual(result.occurrenceOverrides, {
    '2026-03-28': {
      deleted: true,
    },
    '2026-04-20': {
      title: 'Edited title',
    },
  });
});

test('behavior: cleanupTaskRetention deletes expired completed tasks and updates recurring overrides', async () => {
  let deleteFilter;
  let updateFilter;
  let updatePayload;

  const taskModel = {
    deleteMany: async (filter) => {
      deleteFilter = filter;
      return { deletedCount: 2 };
    },
    find: (filter, projection) => {
      assert.deepEqual(projection, { _id: 1, occurrenceOverrides: 1 });
      return recurringQuery([
        {
          _id: 'task-1',
          occurrenceOverrides: {
            '2026-03-01': {
              completedAt: '2026-03-01T09:00:00.000Z',
            },
            '2026-03-05': {
              title: 'Edited title',
              completedAt: '2026-03-05T09:00:00.000Z',
            },
            '2026-04-20': {
              completedAt: '2026-04-20T09:00:00.000Z',
            },
          },
        },
        {
          _id: 'task-2',
          occurrenceOverrides: {
            '2026-04-22': {
              completedAt: '2026-04-22T09:00:00.000Z',
            },
          },
        },
      ]);
    },
    updateOne: async (filter, payload) => {
      updateFilter = filter;
      updatePayload = payload;
      return { matchedCount: 1 };
    },
  };

  const result = await cleanupTaskRetention({
    taskModel,
    now: new Date('2026-04-27T12:00:00.000Z'),
  });

  assert.deepEqual(deleteFilter, getExpiredTaskFilter(new Date('2026-04-27T12:00:00.000Z')));
  assert.deepEqual(updateFilter, { _id: 'task-1' });
  assert.deepEqual(updatePayload, {
    $set: {
      occurrenceOverrides: {
        '2026-04-20': {
          completedAt: '2026-04-20T09:00:00.000Z',
        },
      },
    },
  });
  assert.deepEqual(result, {
    deletedTaskCount: 2,
    updatedTaskCount: 1,
  });
});

test('behavior: cleanupTaskRetention hard-deletes soft-deleted tasks older than cutoff', async () => {
  const result = await cleanupTaskRetention({
    taskModel: createRetentionTaskModel([
      {
        id: 'soft-deleted',
        deletedAt: new Date('2026-03-20T12:00:00.000Z'),
      },
    ]),
    now: new Date('2026-04-27T12:00:00.000Z'),
  });

  assert.equal(result.deletedTaskCount, 1);
});

test('behavior: cleanup keeps unfinished tasks and removes expired completed and deleted tasks', async () => {
  const now = new Date('2026-04-27T12:00:00Z');
  const createdAt = new Date('2026-02-26T12:00:00Z');
  const expired = new Date('2026-03-27T12:00:00Z');
  const tasks = [
    { id: 'weekly', type: 'RECURRING', beginDate: '2026-02-26', recurrence: { frequency: 'WEEKLY' } },
    { id: 'undated', type: 'ONCE' },
    { id: 'cleared-date', type: 'ONCE', date: null, horizon: 'DIRECTION' },
    { id: 'undated-completed', type: 'ONCE', date: null, completedAt: expired },
    { id: 'overdue', type: 'ONCE', date: '2026-02-26' },
    { id: 'completed', type: 'ONCE', completedAt: expired },
    { id: 'deleted', type: 'ONCE', deletedAt: expired },
  ].map(task => ({ createdAt, completedAt: null, deletedAt: null, ...task }));
  let removed;
  await cleanupTaskRetention({
    now,
    taskModel: {
      find: () => recurringQuery([]),
      deleteMany: async filter => {
        removed = tasks.filter(sift(filter)).map(task => task.id);
        return { deletedCount: removed.length };
      },
    },
  });
  assert.deepEqual(removed, ['undated-completed', 'completed', 'deleted']);
});

test('behavior: cleanupTaskRetention keeps tasks inside the retention window', async () => {
  const result = await cleanupTaskRetention({
    taskModel: createRetentionTaskModel([
      {
        id: 'completed-recently',
        completedAt: new Date('2026-04-20T12:00:00.000Z'),
      },
      {
        id: 'deleted-recently',
        deletedAt: new Date('2026-04-20T12:00:00.000Z'),
      },
      {
        id: 'forgotten-dated-recently',
        date: '2026-04-20',
        completedAt: null,
        deletedAt: null,
      },
      {
        id: 'forgotten-undated-recently',
        createdAt: new Date('2026-04-20T12:00:00.000Z'),
        completedAt: null,
        deletedAt: null,
      },
    ]),
    now: new Date('2026-04-27T12:00:00.000Z'),
  });

  assert.equal(result.deletedTaskCount, 0);
});

test('behavior: startTaskRetentionScheduler runs immediately and clears its interval on stop', async () => {
  let intervalDelay;
  let intervalCallback;
  let clearedTimerId = null;
  let cleanupCallCount = 0;

  const scheduler = startTaskRetentionScheduler({
    runCleanup: async () => {
      cleanupCallCount += 1;
    },
    setIntervalFn: (callback, delay) => {
      intervalCallback = callback;
      intervalDelay = delay;
      return 'timer-1';
    },
    clearIntervalFn: (timerId) => {
      clearedTimerId = timerId;
    },
  });

  await Promise.resolve();
  await intervalCallback();

  assert.equal(intervalDelay, DEFAULT_TASK_RETENTION_INTERVAL_MS);
  assert.equal(cleanupCallCount, 2);

  scheduler.stop();

  assert.equal(clearedTimerId, 'timer-1');
});

test('hydrated recent overrides remain intact without changing the task edit time', async () => {
  const Task = require('../models/Task');
  const recent = { title: 'Recent', description: 'Note', emergency: 2, completedAt: null };
  const now = new Date('2026-05-01');
  const hydrate = days => Task.hydrate({ occurrenceOverrides: days });
  const model = createRetentionTaskModel([], [
    hydrate({ '2026-04-29': recent }),
    hydrate({ '2026-03-01': recent, '2026-04-29': recent }),
  ]);
  const writes = [];
  model.updateOne = async (...args) => writes.push(args);
  await cleanupTaskRetention({ taskModel: model, now });
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0][1], { $set: { occurrenceOverrides: { '2026-04-29': recent } } });
  assert.deepEqual(writes[0][2], { timestamps: false });
});

test('cleanup uses the last scheduled day with two UTC days of grace', async () => {
  const old = '2026-03-18';
  const tick = { completedAt: old + 'T12:00:00Z' };
  const tasks = [
    { date: old }, { date: old, endDate: null }, { date: old, endDate: '' },
    { date: old, endDate: '2026-03-26' }, { date: old, endDate: '2026-03-27' },
    {}, { date: null }, { date: '' }, { date: old, type: 'RECURRING' },
    { date: old, trackCompletion: true }, { date: old, deletedAt: new Date('2026-04-26') },
    { date: old, completedAt: new Date('2026-04-26') },
  ].map(task => ({ type: 'ONCE', trackCompletion: false, completedAt: null, deletedAt: null, ...task }));
  const model = createRetentionTaskModel([], [{ _id: 'series', occurrenceOverrides: {
    '2026-03-27': tick, '2026-03-26': tick, '2026-03-25': tick,
  } }]);
  model.deleteMany = async filter => {
    assert.deepEqual(tasks.filter(sift(filter)), tasks.slice(0, 3));
    return { deletedCount: 3 };
  };
  const writes = [];
  model.updateOne = async (_, update) => writes.push(update.$set.occurrenceOverrides);
  await cleanupTaskRetention({ taskModel: model, now: new Date('2026-04-27T00:15:00Z') });
  assert.deepEqual(writes, [{ '2026-03-27': tick, '2026-03-26': tick }]);
});

test('deleted tasks are kept for 30 days after deletion and restored ones for 30 days after restoring', async () => {
  const day = n => new Date(Date.UTC(2026, 3, 27, 12) - n * 864e5);
  const keep = [
    { id: 'finished long ago, deleted lately', completedAt: day(60), deletedAt: day(5) },
    { id: 'legacy done, deleted lately', done: true, updatedAt: day(60), deletedAt: day(5) },
    { id: 'finished long ago, restored lately', completedAt: day(60), restoredAt: day(29) },
    { id: 'legacy done, restored lately', done: true, updatedAt: day(60), restoredAt: day(29) },
    { id: 'no checkbox, restored lately', type: 'ONCE', trackCompletion: false, date: '2026-02-01', restoredAt: day(29) },
    { id: 'unfinished', type: 'ONCE', date: '2026-02-01' },
  ];
  const remove = [
    { id: 'deleted long ago', deletedAt: day(31) },
    { id: 'restored, deleted again long ago', restoredAt: day(20), deletedAt: day(31) },
    { id: 'finished and restored long ago', completedAt: day(60), restoredAt: day(31) },
    { id: 'legacy done', done: true, updatedAt: day(31) },
    { id: 'no checkbox, restored long ago', type: 'ONCE', trackCompletion: false, date: '2026-02-01', restoredAt: day(31) },
  ];
  const all = [...keep, ...remove].map(task => ({ completedAt: null, deletedAt: null, ...task }));
  assert.deepEqual(all.filter(sift(getExpiredTaskFilter(day(0)))).map(task => task.id), remove.map(task => task.id));
});
