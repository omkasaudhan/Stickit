import mongoose from 'mongoose';
import { z } from 'zod';
import { getTemplateByKey, listPublicTemplates } from '../db/templates.js';
import { removeUploadFile } from '../middleware/upload.js';
import { Activity } from '../models/Activity.js';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { ProjectInvite } from '../models/ProjectInvite.js';
import { Project } from '../models/Projects.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { recordActivity } from '../utils/activity.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createAndEmitNotifications,
  emitToProject,
} from '../utils/notifications.js';
import { parseBody } from '../utils/validate.js';

const labelPaletteItemSchema = z.object({
  name: z.string().trim().min(1).max(30),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color'),
});

const createProjectSchema = z.object({
  title: z.string().trim().min(2, 'Project title must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).optional().default(''),
  color: z.string().trim().max(20).optional(),
  memberIds: z.array(z.string()).optional().default([]),
  templateKey: z.enum(['default', 'sprint', 'bug_tracker', 'content']).optional().default('default'),
  includeSampleTasks: z.boolean().optional().default(true),
  labelPalette: z.array(labelPaletteItemSchema).max(40).optional(),
});

const updateProjectSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  color: z.string().trim().max(20).optional(),
  columnOrder: z.array(z.string()).optional(),
  labelPalette: z.array(labelPaletteItemSchema).max(40).optional(),
});

const columnSchema = z.object({
  title: z.string().trim().min(1, 'Column title is required').max(60),
});

const addMemberSchema = z
  .object({
    userId: z.string().optional(),
    email: z.string().trim().email().optional(),
    role: z.enum(['admin', 'member']).optional().default('member'),
  })
  .refine((val) => Boolean(val.userId || val.email), {
    message: 'Either userId or email is required',
  });

const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member']),
});

async function populateProject(projectId) {
  return Project.findById(projectId)
    .populate('owner', 'name email avatarColor avatarUrl')
    .populate('members.user', 'name email avatarColor avatarUrl');
}

function populateBoardTasksQuery(query) {
  return query
    .populate('assignees', 'name email avatarColor avatarUrl')
    .populate('createdBy', 'name email avatarColor avatarUrl')
    .populate('blockedBy', 'title completed columnId')
    .populate('subtasks.assignee', 'name email avatarColor avatarUrl')
    .populate('attachments.uploadedBy', 'name email avatarColor avatarUrl');
}

export const getTemplates = asyncHandler(async (_req, res) => {
  res.json({ templates: listPublicTemplates() });
});

export const listProjects = asyncHandler(async (req, res) => {
  const projects = await Project.find({ 'members.user': req.user._id })
    .populate('owner', 'name email avatarColor avatarUrl')
    .populate('members.user', 'name email avatarColor avatarUrl')
    .sort({ updatedAt: -1 });

  const projectIds = projects.map((p) => p._id);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const taskStats = await Task.aggregate([
    { $match: { project: { $in: projectIds }, archived: { $ne: true } } },
    {
      $group: {
        _id: '$project',
        taskCount: { $sum: 1 },
        completedCount: {
          $sum: { $cond: [{ $eq: ['$completed', true] }, 1, 0] },
        },
        overdueCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$completed', true] },
                  { $ne: ['$dueDate', null] },
                  { $lt: ['$dueDate', startOfToday] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  const statsMap = new Map(
    taskStats.map((item) => [item._id.toString(), item])
  );

  const enriched = projects.map((project) => {
    const stats = statsMap.get(project._id.toString());
    return {
      ...project.toJSON(),
      taskCount: stats?.taskCount || 0,
      completedCount: stats?.completedCount || 0,
      overdueCount: stats?.overdueCount || 0,
    };
  });

  res.json({ projects: enriched });
});

export const createProject = asyncHandler(async (req, res) => {
  const {
    title,
    description,
    color,
    memberIds,
    templateKey,
    includeSampleTasks,
    labelPalette,
  } = parseBody(createProjectSchema, req.body);

  const template = getTemplateByKey(templateKey);
  const validExtraIds = [
    ...new Set(
      memberIds.filter(
        (id) =>
          mongoose.isValidObjectId(id) && id !== req.user._id.toString()
      )
    ),
  ];

  let extraUsers = [];
  if (validExtraIds.length > 0) {
    extraUsers = await User.find({ _id: { $in: validExtraIds } }).select('_id');
  }

  const members = [
    { user: req.user._id, role: 'owner' },
    ...extraUsers.map((u) => ({ user: u._id, role: 'member' })),
  ];

  const columns = template.columns.map((colTitle, position) => ({
    title: colTitle,
    position,
  }));

  const project = await Project.create({
    title,
    description,
    color: color || template.color || '#4f46e5',
    owner: req.user._id,
    members,
    columns,
    labelPalette: labelPalette ?? template.labelPalette ?? [],
  });

  let createdTaskCount = 0;
  if (includeSampleTasks && template.sampleTasks?.length > 0) {
    const colIdByTitle = new Map(project.columns.map((c) => [c.title, c._id]));
    const posByCol = new Map();

    for (const sample of template.sampleTasks) {
      const columnId = colIdByTitle.get(sample.columnTitle) ?? project.columns[0]._id;
      const pos = posByCol.get(columnId.toString()) ?? 0;
      posByCol.set(columnId.toString(), pos + 1);

      await Task.create({
        project: project._id,
        columnId,
        position: pos,
        title: sample.title,
        description: sample.description || '',
        priority: sample.priority || 'medium',
        labels: sample.labels || [],
        isMilestone: Boolean(sample.isMilestone),
        subtasks: (sample.subtasks || []).map((st) => ({
          title: st.title,
          completed: Boolean(st.completed),
        })),
        createdBy: req.user._id,
      });
      createdTaskCount += 1;
    }
  }

  if (extraUsers.length > 0) {
    await createAndEmitNotifications({
      io: req.app.get('io'),
      recipientIds: extraUsers.map((u) => u._id),
      senderId: req.user._id,
      type: 'project_invite',
      projectId: project._id,
      message: `${req.user.name} added you to project "${project.title}"`,
    });
  }

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    actorId: req.user._id,
    action: 'project.created',
    summary: `${req.user.name} created project "${project.title}"`,
  });

  const populated = await populateProject(project._id);
  res.status(201).json({
    project: {
      ...populated.toJSON(),
      taskCount: createdTaskCount,
      completedCount: 0,
      overdueCount: 0,
    },
  });
});

export const getProjectBoard = asyncHandler(async (req, res) => {
  const populatedProject = await populateProject(req.project._id);
  const projectJson = populatedProject.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  const [tasks, archivedCount] = await Promise.all([
    populateBoardTasksQuery(
      Task.find({ project: req.project._id, archived: { $ne: true } })
    ).sort({ position: 1, createdAt: 1 }),
    Task.countDocuments({ project: req.project._id, archived: true }),
  ]);

  res.json({
    project: projectJson,
    tasks,
    archivedCount,
    currentUserRole: req.memberRole,
  });
});

export const getArchivedTasks = asyncHandler(async (req, res) => {
  const tasks = await populateBoardTasksQuery(
    Task.find({ project: req.project._id, archived: true })
  ).sort({ archivedAt: -1, updatedAt: -1 });

  res.json({ tasks });
});

export const getProjectActivities = asyncHandler(async (req, res) => {
  const activities = await Activity.find({ project: req.project._id })
    .populate('actor', 'name email avatarColor avatarUrl')
    .populate('task', 'title')
    .sort({ createdAt: -1 })
    .limit(60);

  res.json({ activities });
});

export const getProjectAnalytics = asyncHandler(async (req, res) => {
  const [tasks, archivedCount] = await Promise.all([
    Task.find({ project: req.project._id, archived: { $ne: true } }),
    Task.countDocuments({ project: req.project._id, archived: true }),
  ]);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const dueSoonLimit = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const totalTasks = tasks.length;
  let completedTasks = 0;
  let overdueTasks = 0;
  let dueSoonTasks = 0;
  let milestoneTasks = 0;
  let blockedTasks = 0;

  const taskDoneMap = new Map(tasks.map((t) => [t._id.toString(), Boolean(t.completed)]));

  const priorityCounts = {
    low: 0,
    medium: 0,
    high: 0,
    urgent: 0,
  };

  const columnCounts = new Map(
    req.project.columns.map((c) => [
      c._id.toString(),
      { columnId: c._id.toString(), title: c.title, position: c.position, total: 0, completed: 0 },
    ])
  );

  const memberCounts = new Map();
  await req.project.populate('members.user', 'name email avatarColor avatarUrl');
  for (const m of req.project.members) {
    if (m.user?._id) {
      memberCounts.set(m.user._id.toString(), {
        user: m.user,
        assigned: 0,
        completed: 0,
        overdue: 0,
      });
    }
  }

  for (const task of tasks) {
    if (task.completed) completedTasks += 1;
    if (task.isMilestone) milestoneTasks += 1;

    const isOverdue =
      !task.completed && task.dueDate && new Date(task.dueDate) < startOfToday;
    if (isOverdue) overdueTasks += 1;

    if (
      !task.completed &&
      task.dueDate &&
      new Date(task.dueDate) >= startOfToday &&
      new Date(task.dueDate) <= dueSoonLimit
    ) {
      dueSoonTasks += 1;
    }

    const hasIncompleteBlocker = (task.blockedBy || []).some(
      (blockerId) => taskDoneMap.get(blockerId.toString()) === false
    );
    if (hasIncompleteBlocker) blockedTasks += 1;

    if (priorityCounts[task.priority] !== undefined) {
      priorityCounts[task.priority] += 1;
    }

    const colEntry = columnCounts.get(task.columnId.toString());
    if (colEntry) {
      colEntry.total += 1;
      if (task.completed) colEntry.completed += 1;
    }

    for (const assigneeId of task.assignees || []) {
      const mEntry = memberCounts.get(assigneeId.toString());
      if (mEntry) {
        mEntry.assigned += 1;
        if (task.completed) mEntry.completed += 1;
        if (isOverdue) mEntry.overdue += 1;
      }
    }
  }

  const completionRate =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  res.json({
    analytics: {
      totalTasks,
      completedTasks,
      activeTasks: totalTasks - completedTasks,
      archivedCount,
      completionRate,
      overdueTasks,
      dueSoonTasks,
      milestoneTasks,
      blockedTasks,
      byPriority: priorityCounts,
      byColumn: [...columnCounts.values()].sort((a, b) => a.position - b.position),
      byMember: [...memberCounts.values()],
    },
  });
});

export const updateProject = asyncHandler(async (req, res) => {
  const { title, description, color, columnOrder, labelPalette } = parseBody(
    updateProjectSchema,
    req.body
  );

  const isEditingSettings =
    title !== undefined || description !== undefined || color !== undefined;
  if (isEditingSettings && !['owner', 'admin'].includes(req.memberRole)) {
    throw new ApiError(403, 'Only project owners or admins can update project settings');
  }

  if (title !== undefined) req.project.title = title;
  if (description !== undefined) req.project.description = description;
  if (color !== undefined) req.project.color = color;
  if (labelPalette !== undefined) req.project.labelPalette = labelPalette;

  let reorderedColumns = false;
  if (columnOrder && columnOrder.length > 0) {
    const orderMap = new Map(columnOrder.map((id, idx) => [id.toString(), idx]));
    req.project.columns.forEach((col) => {
      const nextPos = orderMap.get(col._id.toString());
      if (nextPos !== undefined) {
        col.position = nextPos;
      }
    });
    req.project.columns.sort((a, b) => a.position - b.position);
    reorderedColumns = true;
  }

  await req.project.save();
  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  if (isEditingSettings || reorderedColumns) {
    await recordActivity({
      io: req.app.get('io'),
      projectId: req.project._id,
      actorId: req.user._id,
      action: reorderedColumns ? 'column.reordered' : 'project.updated',
      summary: reorderedColumns
        ? `${req.user.name} reordered board columns`
        : `${req.user.name} updated project settings`,
    });
  }

  res.json({ project: projectJson });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const projectId = req.project._id;

  const tasksWithAttachments = await Task.find({
    project: projectId,
    'attachments.0': { $exists: true },
  }).select('attachments');

  for (const t of tasksWithAttachments) {
    for (const att of t.attachments) {
      removeUploadFile(att.url);
    }
  }

  await Promise.all([
    Task.deleteMany({ project: projectId }),
    Comment.deleteMany({ project: projectId }),
    Notification.deleteMany({ project: projectId }),
    Activity.deleteMany({ project: projectId }),
    ProjectInvite.deleteMany({ project: projectId }),
    req.project.deleteOne(),
  ]);

  emitToProject(req.app.get('io'), projectId, 'project:deleted', {
    projectId: projectId.toString(),
  });

  res.json({ message: 'Project deleted successfully' });
});

export const addColumn = asyncHandler(async (req, res) => {
  const { title } = parseBody(columnSchema, req.body);

  const nextPos =
    req.project.columns.length > 0
      ? Math.max(...req.project.columns.map((c) => c.position)) + 1
      : 0;

  req.project.columns.push({ title, position: nextPos });
  await req.project.save();

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    actorId: req.user._id,
    action: 'column.added',
    summary: `${req.user.name} added column "${title}"`,
  });

  res.status(201).json({ project: projectJson });
});

export const updateColumn = asyncHandler(async (req, res) => {
  const { columnId } = req.params;
  if (!mongoose.isValidObjectId(columnId)) {
    throw new ApiError(400, 'Invalid column ID');
  }

  const { title } = parseBody(columnSchema, req.body);
  const column = req.project.columns.id(columnId);
  if (!column) {
    throw new ApiError(404, 'Column not found');
  }

  const previousTitle = column.title;
  column.title = title;
  await req.project.save();

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  if (previousTitle !== title) {
    await recordActivity({
      io: req.app.get('io'),
      projectId: req.project._id,
      actorId: req.user._id,
      action: 'column.renamed',
      summary: `${req.user.name} renamed column "${previousTitle}" to "${title}"`,
    });
  }

  res.json({ project: projectJson });
});

export const deleteColumn = asyncHandler(async (req, res) => {
  const { columnId } = req.params;
  if (!mongoose.isValidObjectId(columnId)) {
    throw new ApiError(400, 'Invalid column ID');
  }

  if (req.project.columns.length <= 1) {
    throw new ApiError(400, 'A project must keep at least one column');
  }

  const column = req.project.columns.id(columnId);
  if (!column) {
    throw new ApiError(404, 'Column not found');
  }

  const taskCount = await Task.countDocuments({
    project: req.project._id,
    columnId,
    archived: { $ne: true },
  });

  if (taskCount > 0) {
    throw new ApiError(
      400,
      'Move or delete active tasks in this column before removing it'
    );
  }

  const removedTitle = column.title;
  column.deleteOne();
  req.project.columns
    .sort((a, b) => a.position - b.position)
    .forEach((col, index) => {
      col.position = index;
    });

  await req.project.save();

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    actorId: req.user._id,
    action: 'column.deleted',
    summary: `${req.user.name} removed column "${removedTitle}"`,
  });

  res.json({ project: projectJson });
});

export const addMember = asyncHandler(async (req, res) => {
  const { userId, email, role } = parseBody(addMemberSchema, req.body);

  let targetUser = null;
  if (userId) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(400, 'Invalid user ID');
    }
    targetUser = await User.findById(userId);
  } else if (email) {
    targetUser = await User.findOne({ email: email.toLowerCase() });
  }

  if (!targetUser) {
    throw new ApiError(404, 'No user found with that email or ID');
  }

  const alreadyMember = req.project.members.some(
    (m) => m.user.toString() === targetUser._id.toString()
  );

  if (alreadyMember) {
    throw new ApiError(409, 'User is already a member of this project');
  }

  req.project.members.push({ user: targetUser._id, role });
  await req.project.save();

  await createAndEmitNotifications({
    io: req.app.get('io'),
    recipientIds: [targetUser._id],
    senderId: req.user._id,
    type: 'project_invite',
    projectId: req.project._id,
    message: `${req.user.name} invited you to "${req.project.title}"`,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    actorId: req.user._id,
    action: 'member.added',
    summary: `${req.user.name} added ${targetUser.name} as ${role}`,
  });

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  res.status(201).json({ project: projectJson });
});

export const updateMemberRole = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) {
    throw new ApiError(400, 'Invalid user ID');
  }

  if (req.project.owner.toString() === userId) {
    throw new ApiError(400, 'Cannot change the project owner role');
  }

  const { role } = parseBody(updateMemberRoleSchema, req.body);
  const member = req.project.members.find((m) => m.user.toString() === userId);
  if (!member) {
    throw new ApiError(404, 'Member not found in this project');
  }

  member.role = role;
  await req.project.save();

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    actorId: req.user._id,
    action: 'member.role_updated',
    summary: `${req.user.name} updated a member role to ${role}`,
  });

  res.json({ project: projectJson });
});

export const removeMember = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) {
    throw new ApiError(400, 'Invalid user ID');
  }

  if (req.project.owner.toString() === userId) {
    throw new ApiError(400, 'Cannot remove the project owner');
  }

  const isSelf = req.user._id.toString() === userId;
  const isPrivileged = ['owner', 'admin'].includes(req.memberRole);
  if (!isSelf && !isPrivileged) {
    throw new ApiError(403, 'Only owners or admins can remove other members');
  }

  const initialCount = req.project.members.length;
  req.project.members = req.project.members.filter(
    (m) => m.user.toString() !== userId
  );

  if (req.project.members.length === initialCount) {
    throw new ApiError(404, 'Member not found in this project');
  }

  await req.project.save();
  await Task.updateMany(
    { project: req.project._id },
    { $pull: { assignees: userId } }
  );

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    actorId: req.user._id,
    action: 'member.removed',
    summary: isSelf
      ? `${req.user.name} left the project`
      : `${req.user.name} removed a member from the project`,
  });

  res.json({ project: projectJson });
});
