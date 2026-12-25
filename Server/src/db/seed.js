import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../config/db.js';
import { Activity } from '../models/Activity.js';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { Project } from '../models/Projects.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { MODELS, initDatabase } from './init.js';

export const DEMO_PASSWORD = 'Password123!';

const SEED_USERS = [
  {
    key: 'alex',
    name: 'Alex Rivera',
    email: 'alex@stickit.dev',
    avatarColor: '#4f46e5',
  },
  {
    key: 'maya',
    name: 'Maya Lin',
    email: 'maya@stickit.dev',
    avatarColor: '#0891b2',
  },
  {
    key: 'sam',
    name: 'Sam Patel',
    email: 'sam@stickit.dev',
    avatarColor: '#059669',
  },
];

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

/**
 * Clears all Stickit collections while keeping the database and connection intact.
 */
export async function resetDatabase({ connect = true } = {}) {
  if (connect) {
    await connectDB({ exitOnError: false });
  }

  const results = await Promise.all(
    MODELS.map(async (model) => {
      const res = await model.deleteMany({});
      return [model.collection.name, res.deletedCount];
    })
  );

  return Object.fromEntries(results);
}

function buildSeedPlan() {
  return [
    {
      title: 'Stickit Launch Board',
      description: 'Core collaborative Kanban workspace for v1 launch.',
      color: '#4f46e5',
      ownerKey: 'alex',
      members: [
        { key: 'alex', role: 'owner' },
        { key: 'maya', role: 'admin' },
        { key: 'sam', role: 'member' },
      ],
      labelPalette: [
        { name: 'ui', color: '#7c3aed' },
        { name: 'responsive', color: '#0891b2' },
        { name: 'ux', color: '#db2777' },
        { name: 'backend', color: '#4f46e5' },
        { name: 'database', color: '#059669' },
        { name: 'realtime', color: '#dc2626' },
        { name: 'socket.io', color: '#d97706' },
        { name: 'frontend', color: '#0284c7' },
        { name: 'collab', color: '#9333ea' },
        { name: 'auth', color: '#16a34a' },
        { name: 'security', color: '#be123c' },
      ],
      tasks: [
        {
          key: 'mobileLayout',
          columnTitle: 'To Do',
          title: 'Design responsive mobile board layout',
          description: 'Ensure horizontal column scrolling and touch card dragging feel smooth on mobile.',
          priority: 'medium',
          labels: ['ui', 'responsive'],
          dueDate: daysFromNow(5),
          assigneeKeys: ['maya'],
          createdByKey: 'alex',
          subtasks: [
            { title: 'Audit column width on 375px screens', completed: true, assigneeKey: 'maya' },
            { title: 'Test touch drag activation distance', completed: false, assigneeKey: 'maya' },
          ],
          comments: [
            {
              authorKey: 'alex',
              content: 'Hey @Maya Lin let us keep card actions accessible on narrow viewports.',
              mentionKeys: ['maya'],
            },
          ],
        },
        {
          key: 'shortcuts',
          columnTitle: 'To Do',
          title: 'Add column drag-and-drop & list view',
          description: 'Support dragging columns horizontally and switching to List or Calendar view.',
          priority: 'low',
          labels: ['ux'],
          dueDate: daysFromNow(-1),
          assigneeKeys: ['sam'],
          createdByKey: 'maya',
          blockedByKeys: ['dbSetup'],
          comments: [],
        },
        {
          key: 'dbSetup',
          columnTitle: 'In Progress',
          title: 'Set up MongoDB indexes and seed scripts',
          description: 'Verify unique user email indexes, compound task ordering indexes, and demo seeding.',
          priority: 'high',
          labels: ['backend', 'database'],
          dueDate: daysFromNow(0),
          assigneeKeys: ['alex', 'sam'],
          createdByKey: 'alex',
          subtasks: [
            { title: 'Create index sync CLI', completed: true, assigneeKey: 'alex' },
            { title: 'Add idempotent seed data', completed: true, assigneeKey: 'sam' },
            { title: 'Verify integration tests pass', completed: false, assigneeKey: 'alex' },
          ],
          comments: [
            {
              authorKey: 'sam',
              content: 'Compound index on project, columnId, and position is verified @Alex Rivera.',
              mentionKeys: ['alex'],
            },
            {
              authorKey: 'alex',
              content: 'Great, once db:seed is idempotent we can close this out.',
              mentionKeys: [],
            },
          ],
        },
        {
          key: 'realtimeSync',
          columnTitle: 'In Progress',
          title: 'Real-time drag-and-drop position sync',
          description: 'Broadcast column reorders cleanly over Socket.io project rooms.',
          priority: 'urgent',
          labels: ['realtime', 'socket.io'],
          dueDate: daysFromNow(1),
          assigneeKeys: ['maya'],
          createdByKey: 'alex',
          isMilestone: true,
          comments: [],
        },
        {
          key: 'mentions',
          columnTitle: 'Review',
          title: 'Comment @mention notifications',
          description: 'Parse @Name tokens in task comments and emit real-time user notifications.',
          priority: 'medium',
          labels: ['frontend', 'collab'],
          dueDate: daysFromNow(3),
          assigneeKeys: ['sam'],
          createdByKey: 'maya',
          comments: [
            {
              authorKey: 'maya',
              content: '@Sam Patel tested mention notifications and unread counts — ready for final review.',
              mentionKeys: ['sam'],
            },
          ],
        },
        {
          key: 'authFlow',
          columnTitle: 'Done',
          title: 'JWT cookie and Bearer authentication',
          description: 'Implement register, login, logout, and protected API/Socket middleware.',
          priority: 'high',
          labels: ['auth', 'security'],
          dueDate: null,
          completed: true,
          completedAt: daysFromNow(-1),
          assigneeKeys: ['alex'],
          createdByKey: 'alex',
          subtasks: [
            { title: 'Add HTTP-only cookie signing', completed: true, assigneeKey: 'alex' },
            { title: 'Protect Socket.io handshake', completed: true, assigneeKey: 'alex' },
          ],
          comments: [],
        },
      ],
    },
    {
      title: 'Q1 Team Onboarding',
      description: 'Shared checklist and rollout tasks for new collaborators.',
      color: '#059669',
      ownerKey: 'maya',
      members: [
        { key: 'maya', role: 'owner' },
        { key: 'alex', role: 'member' },
      ],
      labelPalette: [
        { name: 'docs', color: '#0284c7' },
        { name: 'notifications', color: '#d97706' },
        { name: 'onboarding', color: '#059669' },
      ],
      tasks: [
        {
          key: 'welcomeDocs',
          columnTitle: 'To Do',
          title: 'Draft workspace onboarding checklist',
          description: 'Document project invite flow, column setup, and notification preferences.',
          priority: 'medium',
          labels: ['docs'],
          dueDate: daysFromNow(6),
          assigneeKeys: ['alex'],
          createdByKey: 'maya',
          comments: [],
        },
        {
          key: 'inviteAlerts',
          columnTitle: 'In Progress',
          title: 'Test member invite links and alerts',
          description: 'Confirm shareable links and email invites onboard collaborators smoothly.',
          priority: 'high',
          labels: ['notifications'],
          dueDate: daysFromNow(4),
          assigneeKeys: ['maya'],
          createdByKey: 'maya',
          isMilestone: true,
          comments: [],
        },
        {
          key: 'workspaceReady',
          columnTitle: 'Done',
          title: 'Provision shared team board',
          description: 'Set default workflow columns and invite initial members.',
          priority: 'low',
          labels: ['onboarding'],
          dueDate: null,
          completed: true,
          completedAt: daysFromNow(-2),
          assigneeKeys: ['maya', 'alex'],
          createdByKey: 'maya',
          comments: [],
        },
      ],
    },
  ];
}

/**
 * Ensures collections/indexes exist and seeds demo Stickit data idempotently.
 */
export async function seedDatabase({ reset = false, connect = true } = {}) {
  if (connect) {
    await connectDB({ exitOnError: false });
  }

  let deletedCounts = null;
  if (reset) {
    deletedCounts = await resetDatabase({ connect: false });
  }

  await initDatabase({ connect: false });

  const seedEmails = SEED_USERS.map((u) => u.email);
  const existingDemoUser = await User.findOne({ email: { $in: seedEmails } }).select('email');
  if (existingDemoUser && !reset) {
    return {
      skipped: true,
      reason: 'Seed data already exists (run "npm run db:reset" to recreate).',
      deletedCounts,
    };
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const createdUsers = await User.insertMany(
    SEED_USERS.map((u) => ({
      name: u.name,
      email: u.email,
      passwordHash,
      avatarColor: u.avatarColor,
    }))
  );

  const userByKey = Object.fromEntries(
    SEED_USERS.map((u, idx) => [u.key, createdUsers[idx]])
  );

  const plan = buildSeedPlan();
  const createdProjects = [];
  const taskByKey = {};
  const pendingDependencies = [];
  const activityDocs = [];
  let totalComments = 0;

  for (const projectDef of plan) {
    const project = await Project.create({
      title: projectDef.title,
      description: projectDef.description,
      color: projectDef.color,
      owner: userByKey[projectDef.ownerKey]._id,
      members: projectDef.members.map((m) => ({
        user: userByKey[m.key]._id,
        role: m.role,
      })),
      labelPalette: projectDef.labelPalette || [],
    });
    createdProjects.push(project);

    activityDocs.push({
      project: project._id,
      task: null,
      actor: userByKey[projectDef.ownerKey]._id,
      action: 'project.created',
      summary: `${userByKey[projectDef.ownerKey].name} created project "${project.title}"`,
    });

    const columnIdByTitle = new Map(
      project.columns.map((col) => [col.title, col._id])
    );
    const columnPositions = new Map();

    for (const taskDef of projectDef.tasks) {
      const columnId = columnIdByTitle.get(taskDef.columnTitle) ?? project.columns[0]._id;
      const position = columnPositions.get(columnId.toString()) ?? 0;
      columnPositions.set(columnId.toString(), position + 1);

      const task = await Task.create({
        project: project._id,
        columnId,
        position,
        title: taskDef.title,
        description: taskDef.description,
        priority: taskDef.priority,
        labels: taskDef.labels,
        dueDate: taskDef.dueDate,
        assignees: taskDef.assigneeKeys.map((k) => userByKey[k]._id),
        createdBy: userByKey[taskDef.createdByKey]._id,
        commentCount: taskDef.comments.length,
        completed: Boolean(taskDef.completed),
        completedAt: taskDef.completedAt ?? null,
        isMilestone: Boolean(taskDef.isMilestone),
        subtasks: (taskDef.subtasks || []).map((st) => ({
          title: st.title,
          completed: Boolean(st.completed),
          assignee: st.assigneeKey ? userByKey[st.assigneeKey]._id : null,
        })),
      });

      taskByKey[taskDef.key] = task;

      if (taskDef.blockedByKeys?.length) {
        pendingDependencies.push({
          task,
          blockedByKeys: taskDef.blockedByKeys,
        });
      }

      activityDocs.push({
        project: project._id,
        task: task._id,
        actor: userByKey[taskDef.createdByKey]._id,
        action: 'task.created',
        summary: `${userByKey[taskDef.createdByKey].name} created "${task.title}" in ${taskDef.columnTitle}`,
      });

      if (taskDef.completed) {
        activityDocs.push({
          project: project._id,
          task: task._id,
          actor: userByKey[taskDef.createdByKey]._id,
          action: 'task.completed',
          summary: `${userByKey[taskDef.createdByKey].name} marked "${task.title}" complete`,
        });
      }

      if (taskDef.comments.length > 0) {
        await Comment.insertMany(
          taskDef.comments.map((c) => ({
            task: task._id,
            project: project._id,
            author: userByKey[c.authorKey]._id,
            content: c.content,
            mentions: c.mentionKeys.map((k) => userByKey[k]._id),
          }))
        );
        totalComments += taskDef.comments.length;
      }
    }
  }

  for (const dep of pendingDependencies) {
    dep.task.blockedBy = dep.blockedByKeys
      .map((k) => taskByKey[k]?._id)
      .filter(Boolean);
    await dep.task.save();
  }

  if (activityDocs.length > 0) {
    await Activity.insertMany(activityDocs);
  }

  const notifications = await Notification.insertMany([
    {
      recipient: userByKey.maya._id,
      sender: userByKey.alex._id,
      type: 'project_invite',
      project: createdProjects[0]._id,
      message: `${userByKey.alex.name} added you to project "${createdProjects[0].title}"`,
      isRead: true,
    },
    {
      recipient: userByKey.maya._id,
      sender: userByKey.alex._id,
      type: 'mention',
      project: createdProjects[0]._id,
      task: taskByKey.mobileLayout._id,
      message: `${userByKey.alex.name} mentioned you in "${taskByKey.mobileLayout.title}"`,
      isRead: false,
    },
    {
      recipient: userByKey.alex._id,
      sender: userByKey.sam._id,
      type: 'mention',
      project: createdProjects[0]._id,
      task: taskByKey.dbSetup._id,
      message: `${userByKey.sam.name} mentioned you in "${taskByKey.dbSetup.title}"`,
      isRead: false,
    },
    {
      recipient: userByKey.alex._id,
      sender: userByKey.maya._id,
      type: 'project_invite',
      project: createdProjects[1]._id,
      message: `${userByKey.maya.name} invited you to "${createdProjects[1].title}"`,
      isRead: false,
    },
    {
      recipient: userByKey.sam._id,
      sender: userByKey.maya._id,
      type: 'mention',
      project: createdProjects[0]._id,
      task: taskByKey.mentions._id,
      message: `${userByKey.maya.name} mentioned you in "${taskByKey.mentions.title}"`,
      isRead: false,
    },
  ]);

  return {
    skipped: false,
    deletedCounts,
    counts: {
      users: createdUsers.length,
      projects: createdProjects.length,
      tasks: Object.keys(taskByKey).length,
      comments: totalComments,
      notifications: notifications.length,
      activities: activityDocs.length,
    },
    demoUsers: SEED_USERS.map((u) => ({ email: u.email, password: DEMO_PASSWORD })),
  };
}

async function runCli() {
  const reset = process.argv.includes('--reset');
  try {
    const result = await seedDatabase({ reset });
    if (result.skipped) {
      console.log(result.reason);
      return;
    }
    if (result.deletedCounts) {
      console.log('Reset collections:', result.deletedCounts);
    }
    console.log('Seeded Stickit database:', result.counts);
    console.log('Demo accounts (password: ' + DEMO_PASSWORD + '):');
    for (const user of result.demoUsers) {
      console.log(`  - ${user.email}`);
    }
  } finally {
    await disconnectDB();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error('Database seed failed:', err.message);
    process.exit(1);
  });
}
