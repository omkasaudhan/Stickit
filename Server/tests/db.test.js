import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';

process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/stickit_db_test';
process.env.JWT_SECRET = 'stickit_db_test_secret_key_32chars';
process.env.NODE_ENV = 'test';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { initDatabase } = await import('../src/db/init.js');
const { DEMO_PASSWORD, resetDatabase, seedDatabase } = await import(
  '../src/db/seed.js'
);
const { User } = await import('../src/models/User.js');
const { Project } = await import('../src/models/Projects.js');
const { Task } = await import('../src/models/Task.js');
const { Comment } = await import('../src/models/Comment.js');
const { Notification } = await import('../src/models/Notification.js');
const { Activity } = await import('../src/models/Activity.js');

before(async () => {
  await connectDB({ exitOnError: false });
  await mongoose.connection.dropDatabase();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDB();
});

test('initDatabase creates collections and syncs indexes, and seedDatabase is idempotent and resettable', async () => {
  const summary = await initDatabase({ connect: false });
  assert.equal(summary.length, 7);
  assert.deepEqual(
    summary.map((s) => s.collection),
    [
      'users',
      'projects',
      'tasks',
      'comments',
      'notifications',
      'activities',
      'projectinvites',
    ]
  );

  for (const item of summary) {
    assert.ok(item.indexes >= 1, `Expected indexes on ${item.collection}`);
  }

  const firstSeed = await seedDatabase({ connect: false });
  assert.equal(firstSeed.skipped, false);
  assert.equal(firstSeed.counts.users, 3);
  assert.equal(firstSeed.counts.projects, 2);
  assert.ok(firstSeed.counts.tasks >= 9);
  assert.ok(firstSeed.counts.comments >= 4);
  assert.ok(firstSeed.counts.notifications >= 5);
  assert.ok(firstSeed.counts.activities >= 10);

  const alex = await User.findOne({ email: 'alex@stickit.dev' }).select(
    '+passwordHash'
  );
  assert.ok(alex);
  assert.equal(await alex.comparePassword(DEMO_PASSWORD), true);

  const secondSeed = await seedDatabase({ connect: false });
  assert.equal(secondSeed.skipped, true);

  const resetSeed = await seedDatabase({ reset: true, connect: false });
  assert.equal(resetSeed.skipped, false);
  assert.equal(resetSeed.deletedCounts.users, 3);

  const [
    userCount,
    projectCount,
    taskCount,
    commentCount,
    notificationCount,
    activityCount,
  ] = await Promise.all([
    User.countDocuments(),
    Project.countDocuments(),
    Task.countDocuments(),
    Comment.countDocuments(),
    Notification.countDocuments(),
    Activity.countDocuments(),
  ]);

  assert.equal(userCount, resetSeed.counts.users);
  assert.equal(projectCount, resetSeed.counts.projects);
  assert.equal(taskCount, resetSeed.counts.tasks);
  assert.equal(commentCount, resetSeed.counts.comments);
  assert.equal(notificationCount, resetSeed.counts.notifications);
  assert.equal(activityCount, resetSeed.counts.activities);

  const cleared = await resetDatabase({ connect: false });
  assert.equal(cleared.users, 3);
  assert.equal(await User.countDocuments(), 0);
});
