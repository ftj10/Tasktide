// INPUT: MONGODB_URI environment variable and existing task documents
// OUTPUT: console cleanup counts
// EFFECT: Removes legacy task fields that no longer belong to each task type
const mongoose = require('mongoose');
const Task = require('../models/Task');

function printHelp() {
  console.log('Usage: node backend/migrations/strip-legacy-task-fields.js');
  console.log('Requires MONGODB_URI in the environment.');
}

async function run() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    printHelp();
    return;
  }

  const mongodbUri = process.env.MONGODB_URI;
  if (!mongodbUri) {
    throw new Error('MONGODB_URI is required');
  }

  await mongoose.connect(mongodbUri);

  const onceLegacyResult = await Task.updateMany(
    { type: 'ONCE' },
    {
      $unset: {
        beginDate: 1,
        endDate: 1,
        weekday: 1,
        recurrence: 1,
        done: 1,
      },
    }
  );

  const onceEmptyOverridesResult = await Task.updateMany(
    {
      type: 'ONCE',
      $or: [
        { occurrenceOverrides: { $exists: false } },
        { occurrenceOverrides: null },
        { occurrenceOverrides: {} },
      ],
    },
    { $unset: { occurrenceOverrides: 1 } }
  );

  const recurringLegacyResult = await Task.updateMany(
    { type: { $in: ['RECURRING', 'PERMANENT'] } },
    {
      $unset: {
        date: 1,
        weekday: 1,
        done: 1,
      },
    }
  );

  console.log(`ONCE legacy fields updated: ${onceLegacyResult.modifiedCount ?? 0}`);
  console.log(`ONCE empty occurrence overrides updated: ${onceEmptyOverridesResult.modifiedCount ?? 0}`);
  console.log(`RECURRING/PERMANENT legacy fields updated: ${recurringLegacyResult.modifiedCount ?? 0}`);
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
