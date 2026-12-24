// INPUT: task-retention helpers plus mocked task-model methods
// OUTPUT: behavior coverage for soft-delete retention cleanup
// EFFECT: Verifies completed tasks expire after 30 days and recurring completion markers are pruned in the background
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_TASK_RETENTION_INTERVAL_MS,
  TASK_RETENTION_DAYS,
  cleanupTaskRetention,
  getTaskRetentionCutoff,
  pruneExpiredOccurrenceOverrides,
  startTaskRetentionScheduler,
} = require('../taskRetention');

function matchesDeleteFilter(task, filter) {
  return filter.$or.some((condition) => {
    if (condition.completedAt?.$lt) {
      return task.completedAt instanceof Date && task.completedAt < condition.completedAt.$lt;
    }

    if (condition.deletedAt?.$lt) {
      return task.deletedAt instanceof Date && task.deletedAt < condition.deletedAt.$lt;
    }

    if (condition.date?.$lt) {
      return task.date < condition.date.$lt && task.completedAt === null && task.deletedAt === null;
    }

    if (condition.date?.$exists === false) {
      return task.date === undefined && task.createdAt < condition.createdAt.$lt && task.completedAt === null && task.deletedAt === null;
    }

    return false;
  });
}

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
      deletedCount: tasks.filter((task) => matchesDeleteFilter(task, filter)).length,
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

  assert.deepEqual(deleteFilter, {
    $or: [
      { completedAt: { $lt: new Date('2026-03-28T12:00:00.000Z') } },
      { deletedAt: { $lt: new Date('2026-03-28T12:00:00.000Z') } },
      { date: { $lt: '2026-03-28' }, completedAt: null, deletedAt: null },
      { date: { $exists: false }, createdAt: { $lt: new Date('2026-03-28T12:00:00.000Z') }, completedAt: null, deletedAt: null },
    ],
  });
  assert.deepEqual(updateFilter, { _id: 'task-1' });
  assert.deepEqual(updatePayload, {
    $set: {
      occurrenceOverrides: {
        '2026-04-20': {
          completedAt: '2026-04-20T09:00:00.000Z',
        },
      },
      updatedAt: new Date('2026-04-27T12:00:00.000Z'),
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

test('behavior: cleanupTaskRetention hard-deletes forgotten tasks with past due dates', async () => {
  const result = await cleanupTaskRetention({
    taskModel: createRetentionTaskModel([
      {
        id: 'forgotten-dated',
        date: '2026-03-20',
        completedAt: null,
        deletedAt: null,
      },
    ]),
    now: new Date('2026-04-27T12:00:00.000Z'),
  });

  assert.equal(result.deletedTaskCount, 1);
});

test('behavior: cleanupTaskRetention hard-deletes forgotten undated tasks older than cutoff', async () => {
  const result = await cleanupTaskRetention({
    taskModel: createRetentionTaskModel([
      {
        id: 'forgotten-undated',
        createdAt: new Date('2026-03-20T12:00:00.000Z'),
        completedAt: null,
        deletedAt: null,
      },
    ]),
    now: new Date('2026-04-27T12:00:00.000Z'),
  });

  assert.equal(result.deletedTaskCount, 1);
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
