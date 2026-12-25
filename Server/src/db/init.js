import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';
import { Activity } from '../models/Activity.js';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { ProjectInvite } from '../models/ProjectInvite.js';
import { Project } from '../models/Projects.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';

export const MODELS = [
  User,
  Project,
  Task,
  Comment,
  Notification,
  Activity,
  ProjectInvite,
];

/**
 * Verifies MongoDB connectivity, creates missing collections, and syncs schema indexes.
 */
export async function initDatabase({ connect = true } = {}) {
  if (connect) {
    await connectDB({ exitOnError: false });
  }

  await mongoose.connection.db.admin().ping();

  const existingCollections = new Set(
    (
      await mongoose.connection.db
        .listCollections({}, { nameOnly: true })
        .toArray()
    ).map((c) => c.name)
  );

  const summary = [];
  for (const model of MODELS) {
    const collectionName = model.collection.name;
    if (!existingCollections.has(collectionName)) {
      await model.createCollection();
    }
    await model.syncIndexes();
    const indexes = await model.collection.indexes();
    summary.push({
      model: model.modelName,
      collection: collectionName,
      indexes: indexes.length,
    });
  }

  return summary;
}

async function runCli() {
  try {
    const summary = await initDatabase();
    console.log('Database initialized and indexes synced:');
    for (const item of summary) {
      console.log(`  - ${item.model} (${item.collection}): ${item.indexes} indexes`);
    }
  } finally {
    await disconnectDB();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error('Database initialization failed:', err.message);
    process.exit(1);
  });
}
