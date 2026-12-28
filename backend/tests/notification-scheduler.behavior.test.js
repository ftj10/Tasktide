// INPUT: notification scheduler helpers plus mocked users and tasks
// OUTPUT: behavior coverage for push notification scheduling and cleanup
// EFFECT: Verifies backend push delivery reaches due desktop and mobile subscriptions without duplicating or retaining expired endpoints
const sift = require('sift');
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  collectDueNotificationsForSubscription,
  dispatchDueNotifications,
} = require('../notificationScheduler');

const settle = async () => { for (let step = 0; step < 20; step += 1) await new Promise(resolve => setImmediate(resolve)); };
const milk = { id: 'milk', title: 'Milk', type: 'ONCE', date: '2026-04-28' };

test('behavior: collectDueNotificationsForSubscription returns daily and task notifications when the local minute is crossed', () => {
  const results = collectDueNotificationsForSubscription({
    subscription: {
      timezone: 'America/Los_Angeles',
      locale: 'en',
      notificationHistory: [],
    },
    tasks: [
      {
        id: 'task-1',
        title: 'Standup',
        type: 'ONCE',
        date: '2026-04-28',
        beginDate: '2026-04-28',
        startTime: '10:15',
        createdAt: '2026-04-28T08:00:00.000Z',
        updatedAt: '2026-04-28T08:00:00.000Z',
      },
    ],
    user: { morningTime: '10:00' },
    previousRunAt: new Date('2026-04-28T16:59:20.000Z'),
    now: new Date('2026-04-28T17:00:20.000Z'),
  });

  assert.deepEqual(results, [
    {
      id: 'daily:2026-04-28:morning',
      payload: {
        title: '1 task today',
        body: 'Standup',
        tag: 'daily:2026-04-28:morning',
        url: '/',
      },
    },
    {
      id: 'task:task-1:2026-04-28:10:15:15',
      payload: {
        title: 'Task Starting Soon: Standup',
        body: 'Starts at 10:15 AM',
        tag: 'task:task-1:2026-04-28:10:15:15',
        url: '/',
      },
    },
  ]);
});

test('behavior: a multi-day task sends one start push and a daily task sends one per occurrence', () => {
  const tasks = [
    { id: 'conference', title: 'Conference', type: 'ONCE', date: '2026-12-22', endDate: '2026-12-24', startTime: '09:00' },
    { id: 'daily', title: 'Standup', type: 'RECURRING', beginDate: '2026-12-22', recurrence: { frequency: 'DAILY' }, startTime: '09:00' },
  ];
  const notifications = ['2026-12-22', '2026-12-23', '2026-12-24'].map(date =>
    collectDueNotificationsForSubscription({
      tasks,
      subscription: { timezone: 'UTC', locale: 'en' },
      previousRunAt: new Date(date + 'T08:44:59Z'),
      now: new Date(date + 'T08:45:00Z'),
    }).map(notification => notification.id)
  );
  assert.deepEqual(notifications, [
    ['task:conference:2026-12-22:09:00:15', 'task:daily:2026-12-22:09:00:15'],
    ['task:daily:2026-12-23:09:00:15'],
    ['task:daily:2026-12-24:09:00:15'],
  ]);
});

test('behavior: an undated task never sends a start push', () => {
  const day = '2026-12-22';
  const results = collectDueNotificationsForSubscription({
    tasks: [
      { id: 'undated', title: 'Learn to sail', type: 'ONCE', date: null, horizon: 'DIRECTION', startTime: '09:00' },
      { id: 'dated', title: 'Standup', type: 'ONCE', date: day, startTime: '09:00' },
    ],
    subscription: { timezone: 'UTC', locale: 'en' },
    previousRunAt: new Date(day + 'T08:44:59Z'),
    now: new Date(day + 'T08:45:00Z'),
  });
  assert.deepEqual(results.map(notification => notification.id), ['task:dated:' + day + ':09:00:15']);
});

test('behavior: dispatch excludes soft-deleted tasks due for a start notification', async () => {
  const task = {
    id: 'deleted', userId: 'user-1', title: 'Meeting', type: 'ONCE',
    date: '2026-04-28', startTime: '11:15', deletedAt: new Date('2026-04-27'),
  };
  let query;
  const pushes = [];
  await dispatchDueNotifications({
    previousRunAt: new Date('2026-04-28T10:59:20Z'),
    now: new Date('2026-04-28T11:00:20Z'),
    userModel: {
      find: async () => [{ _id: 'user-1', morningTime: '10:00', pushSubscriptions: [{ timezone: 'UTC', notificationHistory: [] }] }],
      updateOne: async () => ({}),
    },
    taskModel: { find: async filter => {
      query = filter;
      return [task].filter(sift(filter));
    } },
    sendNotification: async (_, payload) => pushes.push(payload),
  });
  assert.deepEqual(pushes, []);
  assert.deepEqual(query, { userId: 'user-1', deletedAt: null });
});

test('behavior: dispatchDueNotifications records sent history after pruning stale entries', async () => {
  let updatePayload;
  const sendCalls = [];

  const result = await dispatchDueNotifications({
    now: new Date('2026-04-28T17:00:20.000Z'),
    previousRunAt: new Date('2026-04-28T16:59:20.000Z'),
    userModel: {
      find: async () => ([
        {
          _id: 'user-1',
          morningTime: '10:00',
          pushSubscriptions: [
            {
              endpoint: 'https://push.example/sub-1',
              expirationTime: null,
              keys: {
                p256dh: 'p256dh-key',
                auth: 'auth-key',
              },
              timezone: 'America/Los_Angeles',
              locale: 'en',
              userAgent: 'Desktop Browser',
              createdAt: '2026-04-20T10:00:00.000Z',
              updatedAt: '2026-04-20T10:00:00.000Z',
              notificationHistory: [
                {
                  id: 'daily:2026-04-24:10',
                  firedAt: '2026-04-24T17:00:00.000Z',
                },
              ],
            },
          ],
        },
      ]),
      updateOne: async (filter, payload) => {
        updatePayload = payload;
        return { matchedCount: 1 };
      },
    },
    taskModel: {
      find: async () => [milk],
    },
    sendNotification: async (subscription, payload) => {
      sendCalls.push({ subscription, payload });
    },
  });

  assert.deepEqual(result, {
    sentCount: 1,
    removedSubscriptionCount: 0,
  });
  assert.equal(sendCalls.length, 1);
  assert.deepEqual(updatePayload, {
    $set: { 'pushSubscriptions.$.notificationHistory': [
      { id: 'daily:2026-04-28:morning', firedAt: '2026-04-28T17:00:20.000Z' },
    ] },
  });
});

test('behavior: dispatchDueNotifications removes expired subscriptions after a gone response', async () => {
  let updatePayload;

  const result = await dispatchDueNotifications({
    now: new Date('2026-04-28T17:00:20.000Z'),
    previousRunAt: new Date('2026-04-28T16:59:20.000Z'),
    userModel: {
      find: async () => ([
        {
          _id: 'user-1',
          morningTime: '10:00',
          pushSubscriptions: [
            {
              endpoint: 'https://push.example/sub-1',
              expirationTime: null,
              keys: {
                p256dh: 'p256dh-key',
                auth: 'auth-key',
              },
              timezone: 'America/Los_Angeles',
              locale: 'en',
              userAgent: 'Desktop Browser',
              createdAt: '2026-04-20T10:00:00.000Z',
              updatedAt: '2026-04-20T10:00:00.000Z',
              notificationHistory: [],
            },
          ],
        },
      ]),
      updateOne: async (filter, payload) => {
        updatePayload = payload;
        return { matchedCount: 1 };
      },
    },
    taskModel: {
      find: async () => [milk],
    },
    sendNotification: async () => {
      const error = new Error('gone');
      error.statusCode = 410;
      throw error;
    },
  });

  assert.deepEqual(result, {
    sentCount: 0,
    removedSubscriptionCount: 1,
  });
  assert.deepEqual(updatePayload, {
    $pull: { pushSubscriptions: { endpoint: 'https://push.example/sub-1' } },
  });
});

test('uses the plain title in the push and the task id in its tag', () => {
  const notifications = collectDueNotificationsForSubscription({
    subscription: { timezone: 'UTC', locale: 'en', notificationHistory: [] },
    tasks: [{
      id: 'exam', type: 'ONCE', title: ':red[**Exam**] today',
      date: '2026-04-28', beginDate: '2026-04-28', startTime: '10:15',
    }],
    previousRunAt: new Date('2026-04-28T09:59:20Z'),
    now: new Date('2026-04-28T10:00:20Z'),
  });
  const { payload } = notifications.find(({ id }) => id.startsWith('task:'));
  assert.equal(payload.title, 'Task Starting Soon: Exam today');
  assert.equal(payload.tag, 'task:exam:2026-04-28:10:15:15');
});

test('behavior: scheduled scans report errors and continue at the next interval', async () => {
  let tick;
  let calls = 0;
  const errors = [];
  require('../notificationScheduler').startNotificationScheduler({
    runDispatch() {
      calls++;
      if (calls === 1) throw new Error('first scan');
      if (calls === 2) return Promise.reject(new Error('second scan'));
    },
    logger: { error: (message, error) => errors.push(error.message) },
    setIntervalFn: callback => { tick = callback; },
  });
  tick();
  tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 3);
  assert.deepEqual(errors, ['first scan', 'second scan']);
});

test('behavior: users progress independently and each saved subscription keeps its own history', async () => {
  let releaseFirst;
  const first = new Promise(resolve => { releaseFirst = resolve; });
  const retained = { endpoint: 'retained', timezone: 'unavailable', notificationHistory: [] };
  const saved = new Map();
  const errors = [];
  const scan = dispatchDueNotifications({
    now: new Date('2026-04-28T10:00:20Z'),
    userModel: {
      find: async () => [
        { _id: 'first', morningTime: '10:00', pushSubscriptions: [{ endpoint: 'first' }] },
        { _id: 'second', morningTime: '10:00', pushSubscriptions: [retained, { endpoint: 'active' }, { endpoint: 'expired' }] },
        { _id: 'third', morningTime: '10:00', pushSubscriptions: [{ endpoint: 'expired' }] },
      ],
      updateOne: async ({ _id, 'pushSubscriptions.endpoint': endpoint }, { $set, $pull }) => {
        if (_id === 'third') throw new Error('save unavailable');
        if ($set) saved.set(_id, { endpoint, notificationHistory: $set['pushSubscriptions.$.notificationHistory'] });
        if ($pull) saved.set('removed', $pull.pushSubscriptions.endpoint);
      },
    },
    taskModel: { find: async () => [milk] },
    sendNotification: async ({ endpoint }) => {
      if (endpoint === 'first') await first;
      if (endpoint === 'expired') throw Object.assign(new Error('expired'), { statusCode: 404 });
    },
    logger: { error: (message, error) => errors.push(error) },
  });
  await settle();
  const secondFinished = saved.has('second');
  releaseFirst();
  const result = await scan;
  assert.ok(secondFinished);
  assert.deepEqual(result, { sentCount: 2, removedSubscriptionCount: 1 });
  assert.equal(saved.get('removed'), 'expired');
  assert.deepEqual(saved.get('second'), {
    endpoint: 'active',
    notificationHistory: [{ id: 'daily:2026-04-28:morning', firedAt: '2026-04-28T10:00:20.000Z' }],
  });
  assert.equal(errors.length, 2);
});

test('behavior: a delivery deadline retains the subscription and ignores late completion', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const errors = [];
  let rejectDelivery;
  const delivery = new Promise((resolve, reject) => { rejectDelivery = reject; });
  const scan = dispatchDueNotifications({
    now: new Date('2026-04-28T10:00:20Z'),
    pushTimeoutMs: 25,
    userModel: { find: async () => [{ morningTime: '10:00', pushSubscriptions: [{}] }] },
    taskModel: { find: async () => [milk] },
    sendNotification: () => delivery,
    logger: { error: (message, error) => errors.push(error) },
  });
  await settle();
  t.mock.timers.tick(25);
  await settle();
  const errorsAtDeadline = errors.length;
  rejectDelivery(new Error('delivery completed later'));
  assert.deepEqual(await scan, { sentCount: 0, removedSubscriptionCount: 0 });
  assert.equal(errorsAtDeadline, 1);
  assert.equal(errors.length, 1);
});

test('behavior: legacy tasks use the creation day or today as their date fallback', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-04-28T12:00:00Z') });
  t.mock.method(Date.prototype, 'setUTCDate', () => { throw new Error('unexpected date adjustment'); });
  for (const [createdAt, weekday, date] of [
    ['2026-04-21', 1.5, '2026-04-21'],
    ['2026-04-21', 0, '2026-04-21'],
    ['2026-04-21', 8, '2026-04-21'],
    ['2026-04-21', 9, '2026-04-21'],
    ['unavailable', 2, '2026-04-28'],
  ]) {
    const task = { type: 'PERMANENT', createdAt, weekday, recurrence: { frequency: 'DAILY' } };
    const due = collectDueNotificationsForSubscription({
      tasks: [{ ...task, id: 'legacy', startTime: '09:00' }], subscription: {},
      previousRunAt: new Date(date + 'T08:44Z'), now: new Date(date + 'T08:45Z'),
    });
    assert.deepEqual(due.map(item => item.id), ['task:legacy:' + date + ':09:00:15']);
    const dayBefore = clock => new Date(Date.parse(date + clock) - 86400000);
    assert.deepEqual(collectDueNotificationsForSubscription({
      tasks: [{ ...task, id: 'legacy', startTime: '09:00' }], subscription: {},
      previousRunAt: dayBefore('T08:44Z'), now: dayBefore('T08:45Z'),
    }), []);
  }
});

test('behavior: task reminders use local title defaults, bounded titles and whole clock times', () => {
  for (const [locale, fallback] of [['en', 'Task Starting Soon: Untitled task'], ['zh', '任务即将开始：未命名任务']]) {
    const task = { date: '2026-04-28', startTime: '10:15' };
    const results = collectDueNotificationsForSubscription({
      subscription: { locale },
      tasks: [
        { ...task, id: 'default' },
        { ...task, id: 'edited', recurrence: { frequency: 'DAILY' }, occurrenceOverrides: { '2026-04-28': { title: null } } },
        { ...task, id: 'long', title: 'a'.repeat(501) },
        { ...task, id: 'time', title: 'Meeting', startTime: '09:75' },
      ],
      previousRunAt: new Date('2026-04-28T09:59:20Z'),
      now: new Date('2026-04-28T10:00:20Z'),
    }).filter(({ id }) => id.startsWith('task:'));
    assert.equal(results.length, 3);
    assert.equal(results[0].payload.title, fallback);
    assert.equal(results[1].payload.title, fallback);
    assert.equal(results[2].payload.tag, 'task:long:2026-04-28:10:15:15');
  }
});

test('behavior: each device saves successful reminders across delivery outcomes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const timed of [false, true]) {
    const attempted = [];
    const errors = [];
    let saved;
    const scan = dispatchDueNotifications({
      now: new Date('2026-04-28T10:00:20Z'),
      pushTimeoutMs: 20,
      userModel: {
        find: async () => [{ morningTime: '10:00', pushSubscriptions: [{}] }],
        updateOne: async (_, { $set }) => { saved = $set['pushSubscriptions.$.notificationHistory']; },
      },
      taskModel: { find: async () => ['one', 'two'].map(id => ({ id, title: id, date: '2026-04-28', startTime: '10:15' })) },
      sendNotification: async (_, { tag }) => {
        attempted.push(tag);
        if (tag.startsWith('task:one:')) {
          if (timed) return new Promise(() => {});
          throw new Error('delivery unavailable');
        }
      },
      logger: { error: (_, error) => errors.push(error) },
    });
    await settle();
    t.mock.timers.tick(20);
    const result = await scan;
    const ids = ['daily:2026-04-28:morning'];
    if (!timed) ids.push('task:two:2026-04-28:10:15:15');
    assert.deepEqual(result, { sentCount: ids.length, removedSubscriptionCount: 0 });
    assert.deepEqual(saved.map(entry => entry.id), ids);
    assert.equal(attempted.length, timed ? 2 : 3);
    assert.equal(errors.length, 1);
  }
});

test('behavior: devices start independently and retain their saved order', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const calls = [];
  const saved = [];
  const scan = dispatchDueNotifications({
    now: new Date('2026-04-28T10:00:20Z'),
    userModel: {
      find: async () => [{ morningTime: '10:00', pushSubscriptions: [{ endpoint: 'first' }, { endpoint: 'second' }] }],
      updateOne: async filter => { saved.push(filter['pushSubscriptions.endpoint']); },
    },
    taskModel: { find: async () => [milk] },
    sendNotification: async ({ endpoint }) => {
      calls.push(endpoint);
      if (endpoint === 'first') await pending;
    },
  });
  await settle();
  const started = [...calls];
  release();
  assert.deepEqual(await scan, { sentCount: 2, removedSubscriptionCount: 0 });
  assert.deepEqual(started, ['first', 'second']);
  assert.deepEqual(saved.sort(), started);
});

test('behavior: a morning reminder accepts a one-digit hour', () => {
  const results = collectDueNotificationsForSubscription({
    subscription: {}, tasks: [{ date: '2026-04-28', startTime: '9:00', title: 'Class' }],
    previousRunAt: new Date('2026-04-28T08:44Z'), now: new Date('2026-04-28T08:45Z'),
  });
  assert.equal(results[0]?.payload.body, 'Starts at 9:00 AM');
});

test('behavior: a changed day inherits the task title when its title is empty', () => {
  for (const title of [null, '', '   ']) {
    const results = collectDueNotificationsForSubscription({
      subscription: {},
      tasks: [{ date: '2026-04-28', title: 'Seminar', recurrence: { frequency: 'DAILY' },
        occurrenceOverrides: { '2026-04-28': { title, startTime: '9:00' } } }],
      previousRunAt: new Date('2026-04-28T08:44Z'), now: new Date('2026-04-28T08:45Z'),
    });
    assert.equal(results[0]?.payload.title, 'Task Starting Soon: Seminar');
  }
});

test('behavior: devices share the two candidate days and read each once', async () => {
  let reads = 0;
  const overrides = {
    get '2026-04-28'() { reads++; return { startTime: '9:00' }; },
    get '2026-04-29'() { reads++; return { startTime: '9:00' }; },
  };
  const errors = [];
  const result = await dispatchDueNotifications({
    now: new Date('2026-04-28T08:45Z'),
    userModel: {
      find: async () => [{ morningTime: '10:00', pushSubscriptions: [{}, {}, {}, {}, {}] }],
      updateOne: async () => ({}),
    },
    taskModel: { find: async () => [{
      date: '2026-04-28', title: 'Class', recurrence: { frequency: 'DAILY' }, occurrenceOverrides: overrides,
    }] },
    sendNotification: async () => {},
    logger: { error: (_, error) => errors.push(error) },
  });
  assert.deepEqual(errors, []);
  assert.equal(result.sentCount, 5);
  assert.equal(reads, 2);
});

test('behavior: calendar dates use the date portion of a timestamp', () => {
  const due = collectDueNotificationsForSubscription({
    tasks: [{ date: '2026-04-28T15:00:00Z', id: 'lecture', startTime: '09:00' }], subscription: {},
    previousRunAt: new Date('2026-04-28T08:44Z'), now: new Date('2026-04-28T08:45Z'),
  });
  assert.deepEqual(due.map(item => item.id), ['task:lecture:2026-04-28:09:00:15']);
});

test('Schedule-Only tasks notify fifteen minutes before start unless skipped', () => {
  const day = '2026-04-28';
  const completedAt = day + 'T07:00Z';
  for (const [schedule, expected] of [
    [{ recurrence: { frequency: 'DAILY' } }, 1],
    [{ recurrence: { frequency: 'DAILY' }, occurrenceOverrides: { [day]: { completedAt } } }, 1],
    [{ recurrence: { frequency: 'DAILY' }, occurrenceOverrides: { [day]: { completedAt, deleted: true } } }, 0],
    [{ type: 'ONCE', completedAt }, 1],
  ]) {
    const results = collectDueNotificationsForSubscription({
      subscription: {}, tasks: [{ date: day, title: 'Lecture', trackCompletion: false, startTime: '09:00', ...schedule }],
      previousRunAt: new Date(day + 'T08:44Z'), now: new Date(day + 'T08:45Z'),
    });
    assert.equal(results.length, expected);
  }
});

test('changes during delivery survive history updates and a 410', async () => {
  let devices = ['removed', 'active', 'gone'].map(endpoint => ({ endpoint }));
  await dispatchDueNotifications({
    now: new Date('2026-04-28T10:00:20Z'),
    userModel: {
      find: async () => [{ _id: 'account', morningTime: '10:00', pushSubscriptions: structuredClone(devices) }],
      updateOne: async (filter, { $set, $pull }) => {
        assert.equal(filter._id, 'account');
        if ($pull) devices = devices.filter(row => row.endpoint !== $pull.pushSubscriptions.endpoint);
        else {
          const row = devices.find(item => item.endpoint === filter['pushSubscriptions.endpoint']);
          if (row) row.notificationHistory = $set['pushSubscriptions.$.notificationHistory'];
        }
      },
    },
    taskModel: { find: async () => [milk] },
    sendNotification: async ({ endpoint }) => {
      if (endpoint === 'removed') devices.splice(0, 1, { endpoint: 'new' });
      if (endpoint === 'gone') throw Object.assign(new Error(), { statusCode: 410 });
    },
  });
  assert.deepEqual(devices, [{ endpoint: 'new' }, {
    endpoint: 'active', notificationHistory: [{ id: 'daily:2026-04-28:morning', firedAt: '2026-04-28T10:00:20.000Z' }],
  }]);
});

for (const { name, task, moment } of require('./fixtures/time-zones.json').filter(item => !item.rows)) {
  test(name, () => {
    assert.equal(require('../notificationScheduler').startMoment(task), moment ? Date.parse(moment) : null);
  });
}

test('one start near midnight is due at the same instant on both devices', () => {
  const task = { type: 'ONCE', id: 'm', title: 'Meet', date: '2026-01-11', startTime: '00:05', timeZone: 'America/Toronto' };
  const now = new Date('2026-01-11T04:50Z');
  for (const [timezone, label] of [['America/Toronto', '12:05 AM'], ['America/Vancouver', '9:05 PM']]) {
    const options = { tasks: [task], subscription: { timezone, locale: 'en' }, now };
    const due = collectDueNotificationsForSubscription({ ...options, previousRunAt: new Date(now - 1) });
    assert.deepEqual(due.map(item => [item.id, item.payload.body]), [['task:m:2026-01-11:00:05:America/Toronto:15', (timezone === 'America/Toronto' ? 'Starts tomorrow at ' : 'Starts at ') + label]]);
    assert.deepEqual(collectDueNotificationsForSubscription({ ...options, previousRunAt: now }), []);
  }
});

test('a scan shares starts and each device remembers the stored date across travel', async () => {
  const devices = ['America/Vancouver', 'America/Toronto'].map(timezone => ({ endpoint: timezone, timezone, locale: 'en' }));
  const sent = [];
  let startTime = '22:00';
  const options = {
    now: new Date('2026-01-11T05:45:00Z'),
    userModel: {
      find: async () => [{ _id: 'u', morningTime: '10:00', pushSubscriptions: devices }],
      updateOne: async (filter, { $set }) => {
        const device = devices.find(item => item.endpoint === filter['pushSubscriptions.endpoint']);
        device.notificationHistory = $set['pushSubscriptions.$.notificationHistory'];
      },
    },
    taskModel: { find: async () => [{ id: 'm', title: 'Call', type: 'ONCE', date: '2026-01-10',
      startTime, timeZone: 'America/Vancouver' }] },
    sendNotification: async (_, message) => sent.push(message.body),
  };
  await dispatchDueNotifications(options);
  assert.deepEqual(sent.sort(), ['Starts at 10:00 PM', 'Starts at 1:00 AM'].sort());
  for (const device of devices) {
    assert.equal(device.notificationHistory[0].id, 'task:m:2026-01-10:22:00:America/Vancouver:15');
    device.timezone = 'UTC';
  }
  await dispatchDueNotifications(options);
  assert.equal(sent.length, 2);
  startTime = '23:00';
  await dispatchDueNotifications({ ...options, now: new Date('2026-01-11T06:45Z') });
  assert.deepEqual(sent.slice(2), ['Starts at 7:00 AM', 'Starts at 7:00 AM']);
});

for (const [change, fields, clock] of [
  ['keeps the clock time', { timeMode: 'keep' }, 'keep'],
  ['re-enters the clock time in Vancouver', { timeZone: 'America/Vancouver' }, 'America/Vancouver'],
]) {
  test(`a task reminds again when the user ${change}`, async () => {
    const device = { endpoint: 'device', timezone: 'America/Vancouver', locale: 'en' };
    const task = { id: 'm', title: 'Call', type: 'ONCE', date: '2026-01-10',
      startTime: '14:00', timeZone: 'America/Toronto' };
    const sent = [];
    const options = {
      userModel: {
        find: async () => [{ _id: 'u', morningTime: '10:00', pushSubscriptions: [device] }],
        updateOne: async (_, { $set }) => {
          device.notificationHistory = $set['pushSubscriptions.$.notificationHistory'];
        },
      },
      taskModel: { find: async () => [task] },
      sendNotification: async (_, message) => sent.push(message.body),
    };

    const originalReminder = new Date('2026-01-10T18:45Z');
    await dispatchDueNotifications({ ...options, now: originalReminder });
    assert.deepEqual(sent, ['Starts at 11:00 AM']);
    device.timezone = 'America/Toronto';
    await dispatchDueNotifications({ ...options, now: originalReminder });
    assert.equal(sent.length, 1);

    device.timezone = 'America/Vancouver';
    Object.assign(task, fields);
    await dispatchDueNotifications({ ...options, now: new Date('2026-01-10T21:45Z') });
    assert.deepEqual(sent, ['Starts at 11:00 AM', 'Starts at 2:00 PM']);
    assert.deepEqual(device.notificationHistory.map(entry => entry.id), [
      'task:m:2026-01-10:14:00:America/Toronto:15', `task:m:2026-01-10:14:00:${clock}:15`,
    ]);
  });
}

test('a scan skips distant and finished starts before calling Intl', t => {
  const format = Intl.DateTimeFormat.prototype.formatToParts;
  const parts = t.mock.method(Intl.DateTimeFormat.prototype, 'formatToParts', format);
  const task = { type: 'ONCE', id: 'near', title: 'Talk', date: '2026-01-10',
    startTime: '14:00', timeZone: 'America/Vancouver' };
  const finished = { ...task, id: 'finished', completedAt: '2026-01-10T20:00Z' };
  const tasks = [task, { ...finished, id: 'schedule', trackCompletion: false }];
  const options = { subscription: { timezone: 'UTC' }, now: new Date('2026-01-10T21:45Z'),
    previousRunAt: new Date('2026-01-10T21:44Z') };
  const expected = collectDueNotificationsForSubscription({ ...options, tasks });
  assert.deepEqual(expected.map(item => item.id), ['task:near:2026-01-10:14:00:America/Vancouver:15', 'task:schedule:2026-01-10:14:00:America/Vancouver:15']);
  const baseline = parts.mock.callCount();
  const distant = ['2026-01-07', '2026-01-13'].map(date => ({ ...task, date }));
  assert.deepEqual(collectDueNotificationsForSubscription({ ...options, tasks: [...tasks, finished, ...distant] }), expected);
  assert.equal(parts.mock.callCount() - baseline, baseline);
});

test('a repeating task with a stored time zone keeps the clock time of the device', () => {
  const tasks = [{ id: 'gym', title: 'Gym', type: 'RECURRING', beginDate: '2026-01-05', startTime: '14:00',
    timeZone: 'America/Toronto', recurrence: { frequency: 'DAILY', interval: 1, weekdays: [], monthDays: [], until: null } }];
  const due = now => collectDueNotificationsForSubscription({ subscription: { timezone: 'Asia/Shanghai', locale: 'en' },
    tasks, now: new Date(now), previousRunAt: new Date(new Date(now) - 60000) });
  assert.deepEqual(due('2026-01-05T18:45Z'), []);
  assert.deepEqual(due('2026-01-10T05:45Z').map(item => [item.id, item.payload.body]),
    [['task:gym:2026-01-10:14:00:15', 'Starts at 2:00 PM']]);
});

for (const { name, task, zone, setting, rows, shownDay } of require('./fixtures/time-zones.json').filter(item => item.rows)) {
  test('repeat reminder: ' + name, () => {
    const options = { subscription: { timezone: zone, locale: 'en' }, tasks: [{ ...task, id: 'm', title: 'Call' }], user: setting ?? {} };
    const check = now => collectDueNotificationsForSubscription({ ...options, now, previousRunAt: new Date(now - 1) })
      .filter(item => item.id.startsWith('task:'));
    if (!rows.length) assert.deepEqual(check(new Date(shownDay + 'T05:45Z')), []);
    for (const [date, time, moment] of rows) {
      const original = task.occurrenceOverrides?.[date]?.startTime ?? task.startTime;
      const own = task.timeZone ?? setting?.repeatTimeZone;
      const now = new Date(Date.parse(moment ?? shownDay + 'T22:00-05:00') - 900000);
      const label = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(shownDay + 'T' + time + 'Z'));
      assert.deepEqual(check(now).map(item => [item.id, item.payload.body]), [
        ['task:m:' + date + ':' + original + (moment ? ':' + own : '') + ':15', (time < '00:15' ? 'Starts tomorrow at ' : 'Starts at ') + label],
      ]);
      assert.deepEqual(check(new Date(+now + 1)), []);
    }
  });
}

test('a following repeat checks midnight overrides once, ignoring finished and deleted days', async t => {
  const day = '2026-01-11';
  const task = { id: 'm', title: 'Call', beginDate: day, startTime: '17:00', recurrence: { frequency: 'DAILY' } };
  const devices = ['America/Toronto','America/Vancouver'].map(timezone => ({ timezone, endpoint: timezone }));
  const user = { _id: 'a', repeatTimes: 'follow', repeatTimeZone: 'America/Toronto', pushSubscriptions: devices };
  const messages = [];
  let override = { startTime: '00:05' };
  const parts = t.mock.method(Intl.DateTimeFormat.prototype, 'formatToParts');
  const options = {
    userModel: {
      find: async (_, projection) => {
        assert.equal(projection.repeatTimes, 1);
        assert.equal(projection.repeatTimeZone, 1);
        return [user];
      },
      updateOne: async (query, { $set }) => {
        devices.find(d => d.endpoint === query['pushSubscriptions.endpoint']).notificationHistory = $set['pushSubscriptions.$.notificationHistory'];
      },
    },
    taskModel: { find: async () => [{ ...task, occurrenceOverrides: { [day]: override } },
      ...Array.from({ length: 500 }, () => ({ ...task, startTime: '14:00' }))] },
    sendNotification: async (_, payload) => messages.push(payload.body),
  };
  const scan = now => dispatchDueNotifications({ ...options, now: new Date(now) });
  await scan('2026-01-11T04:50Z');
  assert.deepEqual(messages.sort(), ['Starts at 9:05 PM', 'Starts tomorrow at 12:05 AM']);
  assert.ok(parts.mock.callCount() < 25);
  for (const device of devices) {
    assert.equal(device.notificationHistory[0].id, 'task:m:2026-01-11:00:05:America/Toronto:15');
    device.timezone = 'UTC';
  }
  await scan('2026-01-11T04:50Z');
  override = { startTime: '00:10', completedAt: day };
  await scan('2026-01-11T04:55Z');
  override = { startTime: '00:10', deleted: true };
  await scan('2026-01-11T04:55Z');
  assert.equal(messages.length, 2);
  override = { startTime: '00:10' };
  await scan('2026-01-11T04:55Z');
  assert.equal(messages.length, 4);
  task.timeMode = 'keep';
  override = { startTime: '05:10' };
  await scan('2026-01-11T04:55Z');
  assert.equal(messages.length, 6);
  assert.equal(devices[0].notificationHistory.at(-1).id, 'task:m:2026-01-11:05:10:15');
});

test('a following repeat at midnight is sent, and a long pause skips expired starts', () => {
  const task = { id: 'm', title: 'Call', type: 'RECURRING', timeMode: 'follow', timeZone: 'America/Toronto',
    beginDate: '2026-01-01', startTime: '00:00', recurrence: { frequency: 'DAILY' } };
  const ids = (previousRunAt, now) => collectDueNotificationsForSubscription({ subscription: { timezone: 'UTC' },
    tasks: [task], previousRunAt: new Date(previousRunAt), now: new Date(now) }).map(item => item.id).filter(id => id.startsWith('task:'));
  assert.deepEqual(ids('2026-01-11T04:44:30Z', '2026-01-11T04:45:30Z'), ['task:m:2026-01-11:00:00:America/Toronto:15']);
  assert.deepEqual(ids('2026-01-08T12:00Z', '2026-01-11T12:00Z'), []);
  task.startTime = '23:59';
  assert.deepEqual(ids('2026-01-11T04:43:30Z', '2026-01-11T04:45:30Z'), ['task:m:2026-01-10:23:59:America/Toronto:15']);
});

test('an old one-time task without a zone ignores the account setting for repeating tasks', () => {
  const task = { id: 'm', title: 'Call', type: 'ONCE', date: '2026-01-11', beginDate: '2026-01-11', startTime: '14:00' };
  const due = collectDueNotificationsForSubscription({ subscription: { timezone: 'UTC', locale: 'en' }, tasks: [task],
    user: { repeatTimes: 'follow', repeatTimeZone: 'America/Toronto' },
    previousRunAt: new Date('2026-01-11T13:44:30Z'), now: new Date('2026-01-11T13:45:30Z') });
  assert.deepEqual(due.map(item => item.id), ['task:m:2026-01-11:14:00:15']);
});

test('one scan shares clock calculations across 5000 tasks on five devices', async t => {
  const devices = ['UTC', 'America/Toronto', 'America/Edmonton', 'Asia/Shanghai', 'Europe/London'].map(timezone => ({ timezone }));
  const tasks = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), title: 'Meeting', beginDate: '2026-01-01',
    recurrence: { frequency: 'DAILY' }, startTime: String(i % 24).padStart(2, '0') + ':' + String(Math.floor(i / 24) % 60).padStart(2, '0') }));
  const started = performance.now();
  const result = await dispatchDueNotifications({ now: new Date('2026-01-10T13:30Z'),
    userModel: { find: async () => [{ morningTime: '10:00', pushSubscriptions: devices }], updateOne: async () => ({}) },
    taskModel: { find: async () => tasks }, sendNotification: async () => {} });
  t.diagnostic('scan ms ' + (performance.now() - started));
  assert.equal(result.sentCount, 15);
  const parts = t.mock.method(Intl.DateTimeFormat.prototype, 'formatToParts');
  collectDueNotificationsForSubscription({ subscription: devices[1], tasks,
    previousRunAt: new Date('2026-03-08T06:29Z'), now: new Date('2026-03-08T06:30Z') });
  assert.ok(parts.mock.callCount() < 100);
});

for (const example of require('./fixtures/notify-before.json')) {
  test('start push ' + example.name, () => {
    const scan = (previousRunAt, now) => collectDueNotificationsForSubscription({
      tasks: example.tasks, user: { notifyBefore: example.account }, subscription: { timezone: example.zone },
      previousRunAt: new Date(previousRunAt), now: new Date(now),
    }).filter(item => item.id.startsWith('task:'));
    const due = scan(example.previous, example.now);
    assert.equal(due.length, example.expected.length);
    assert.equal(new Set(due.map(item => item.payload.tag)).size, due.length);
    example.expected.forEach(({ task, moment, day }, index) => {
      const { id, payload } = due[index];
      assert.equal(payload.tag, id);
      assert.equal(id.split(':')[1], task);
      assert.equal(payload.body.includes('tomorrow'), day === 'tomorrow');
      assert.ok(scan(Date.parse(moment) - 1, moment).some(item => item.id === id));
      assert.deepEqual(scan(moment, Date.parse(moment) + 1), []);
    });
  });
}

test('changed account lead fires once again, despite damaged tasks', async () => {
  const device = { timezone: 'UTC', locale: 'zh' };
  const user = { notifyBefore: 1440, pushSubscriptions: [device] };
  const task = { id: 'x', date: '2026-01-11', startTime: '14:00' };
  const sent = [];
  const scan = now => dispatchDueNotifications({ now: new Date(now),
    userModel: { find: async (_, projection) => { assert.equal(projection.notifyBefore, 1); return [user]; },
      updateOne: async (_, { $set }) => { device.notificationHistory = $set['pushSubscriptions.$.notificationHistory']; } },
    taskModel: { find: async () => [null, { ...task, notifyBefore: '0' }, task] },
    sendNotification: async (_, payload) => sent.push(payload) });
  await scan('2026-01-10T14:00Z');
  user.notifyBefore = 0;
  await scan('2026-01-11T14:00Z');
  await scan('2026-01-11T14:00Z');
  assert.deepEqual(sent.map(item => item.body), ['明天 14:00 开始', '开始时间 14:00']);
  assert.notEqual(sent[0].tag, sent[1].tag);
});

test('daily messages come at the times of the account, in the zone of each device, once a day', async () => {
  const history = {};
  const user = { _id: 'account' };
  const tasks = [{ ...milk, startTime: '23:00' }];
  const sent = [];
  async function run(from, now) {
    sent.length = 0;
    await dispatchDueNotifications({
      now: new Date(now), previousRunAt: new Date(from),
      userModel: {
        find: async () => [{ ...user, pushSubscriptions: ['UTC', 'America/Vancouver'].map(timezone => ({
          endpoint: timezone, timezone, locale: timezone === 'UTC' ? 'zh' : 'en', notificationHistory: history[timezone] })) }],
        updateOne: async (filter, { $set }) => {
          history[filter['pushSubscriptions.endpoint']] = $set['pushSubscriptions.$.notificationHistory'];
        },
      },
      taskModel: { find: async () => tasks },
      sendNotification: async ({ endpoint }, payload) => sent.push([endpoint, payload.tag, payload.title, payload.url]),
    });
    return sent.slice();
  }
  assert.deepEqual(await run('2026-04-28T07:59:30Z', '2026-04-28T08:00:30Z'), [['UTC', 'daily:2026-04-28:morning', '今天有 1 项任务', '/']]);
  assert.deepEqual(await run('2026-04-28T14:59:30Z', '2026-04-28T15:00:30Z'), [['America/Vancouver', 'daily:2026-04-28:morning', '1 task today', '/']]);
  assert.deepEqual(await run('2026-04-28T10:00:00Z', '2026-04-28T10:01:00Z'), []);
  user.morningTime = '16:00';
  assert.deepEqual(await run('2026-04-28T15:59:30Z', '2026-04-28T16:00:30Z'), []);
  user.eveningTime = '16:30';
  assert.deepEqual(await run('2026-04-28T16:59:30Z', '2026-04-28T17:00:30Z'), []);
  user.eveningTime = '18:00';
  assert.deepEqual(await run('2026-04-28T17:59:30Z', '2026-04-28T18:00:30Z'), [['UTC', 'daily:2026-04-28:evening', '今天还有 1 项任务未完成', '/']]);
  Object.assign(user, { morningTime: 'off', eveningTime: 'off' });
  delete history.UTC;
  assert.deepEqual(await run('2026-04-28T07:59:30Z', '2026-04-28T08:00:30Z'), []);
  assert.deepEqual(await run('2026-04-28T16:59:30Z', '2026-04-28T17:00:30Z'), []);
  Object.assign(user, { morningTime: '20:00', eveningTime: '20:00' });
  assert.deepEqual((await run('2026-04-28T19:59:30Z', '2026-04-28T20:00:30Z')).map(item => item[1]), ['daily:2026-04-28:morning', 'daily:2026-04-28:evening']);
});

test('nothing to say sends nothing, and the day is read once per zone and only when a message is due', () => {
  const options = { subscription: { timezone: 'UTC', locale: 'en' }, tasks: [milk] };
  const at = (now, extra) => collectDueNotificationsForSubscription({
    ...options, previousRunAt: new Date(Date.parse(now) - 60000), now: new Date(now), ...extra,
  }).map(item => item.id);
  assert.deepEqual(at('2026-04-28T08:00:20Z'), ['daily:2026-04-28:morning']);
  assert.deepEqual(at('2026-04-28T17:00:20Z'), ['daily:2026-04-28:evening']);
  assert.deepEqual(at('2026-04-29T08:00:20Z'), []);
  assert.deepEqual(at('2026-04-29T17:00:20Z'), []);
  let days = 0;
  const count = () => { days += 1; return { today: [], ahead: [], allDay: [], overdue: 0 }; };
  at('2026-04-28T09:00:20Z', { days: count });
  assert.equal(days, 0);
  at('2026-04-28T08:00:20Z', { days: count });
  assert.equal(days, 1);
});

test('a daily message inside the hour that a clock change skips still comes, and one in the repeated hour comes once', () => {
  const at = (from, now, history = []) => collectDueNotificationsForSubscription({
    subscription: { timezone: 'America/New_York', locale: 'en', notificationHistory: history }, user: { morningTime: '02:30', eveningTime: '01:30' },
    tasks: [{ ...milk, date: now.slice(0, 10) }], previousRunAt: new Date(from), now: new Date(now),
  }).map(item => item.id);
  assert.deepEqual(at('2027-03-14T06:59:30Z', '2027-03-14T07:00:30Z'), ['daily:2027-03-14:morning']);
  assert.deepEqual(at('2026-11-01T05:29:30Z', '2026-11-01T05:30:30Z'), ['daily:2026-11-01:evening']);
  assert.deepEqual(at('2026-11-01T06:29:30Z', '2026-11-01T06:30:30Z', [{ id: 'daily:2026-11-01:evening' }]), []);
});

test('a large account with many devices reads each day once per zone and leaves the server free in between', async () => {
  let reads = 0;
  const big = { ...milk, get title() { reads += 1; return 'Milk'; } };
  const order = [];
  let free = 0;
  let scanning = true;
  const count = () => { free += 1; if (scanning) setTimeout(count, 0); };
  setTimeout(count, 0);
  async function run(zones) {
    reads = 0;
    await dispatchDueNotifications({
      now: new Date('2026-04-28T08:00:20Z'),
      userModel: {
        find: async () => [{ _id: 'big', pushSubscriptions: zones.map((timezone, index) => ({ endpoint: String(index), timezone })) }],
        updateOne: async () => {},
      },
      taskModel: { find: async () => { const until = Date.now() + 5; while (Date.now() < until); return [big]; } },
      sendNotification: async ({ endpoint }) => { order.push([endpoint, free]); const until = Date.now() + 5; while (Date.now() < until); },
    });
    return reads;
  }
  const one = await run(['UTC']);
  const same = await run(['UTC', 'UTC', 'UTC', 'UTC']);
  const zones = await run(['UTC', 'Africa/Abidjan', 'Africa/Accra', 'Africa/Dakar']);
  scanning = false;
  assert.equal(same, one);
  assert.equal(zones, one + 3);
  assert.equal(order.length, 9);
  assert.ok(order.at(-1)[1] > order.at(-4)[1], 'timers ran between the devices');
});
