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
    previousRunAt: new Date('2026-04-28T16:59:20.000Z'),
    now: new Date('2026-04-28T17:00:20.000Z'),
  });

  assert.deepEqual(results, [
    {
      id: 'daily:2026-04-28:10',
      payload: {
        title: 'Daily Reminder',
        body: "Don't forget your tasks for today.",
        tag: 'daily-2026-04-28',
        url: '/',
      },
    },
    {
      id: 'task:task-1:2026-04-28',
      payload: {
        title: 'Task Starting Soon: Standup',
        body: 'Starts at 10:15 AM',
        tag: 'task-Standup-10:15',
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
    ['task:conference:2026-12-22', 'task:daily:2026-12-22'],
    ['task:daily:2026-12-23'],
    ['task:daily:2026-12-24'],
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
  assert.deepEqual(results.map(notification => notification.id), ['task:dated:' + day]);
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
      find: async () => [{ _id: 'user-1', pushSubscriptions: [{ timezone: 'UTC', notificationHistory: [] }] }],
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
      find: async () => ([]),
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
    $set: {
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
              id: 'daily:2026-04-28:10',
              firedAt: '2026-04-28T17:00:20.000Z',
            },
          ],
        },
      ],
    },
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
      find: async () => ([]),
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
    $set: {
      pushSubscriptions: [],
    },
  });
});

test('uses the plain task title in both the push notification and its tag', () => {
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
  assert.equal(payload.tag, 'task-Exam today-10:15');
});
