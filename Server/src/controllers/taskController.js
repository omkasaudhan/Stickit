import mongoose from 'mongoose';
import { z } from 'zod';
import { assertProjectMembership } from '../middleware/projectAccess.js';
import { removeUploadFile } from '../middleware/upload.js';
import { Activity } from '../models/Activity.js';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { Project } from '../models/Projects.js';
import { Task } from '../models/Task.js';
import { recordActivity } from '../utils/activity.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createAndEmitNotifications,
  emitToProject,
} from '../utils/notifications.js';
import { parseBody } from '../utils/validate.js';

const subtaskInputSchema = z.object({
  _id: z.string().optional(),
  title: z.string().trim().min(1, 'Subtask title is required').max(200),
  completed: z.boolean().optional().default(false),
  assignee: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(200),
  description: z.string().trim().max(5000).optional().default(''),
  columnId: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  labels: z.array(z.string().trim().min(1).max(30)).max(8).optional().default([]),
  dueDate: z.string().nullable().optional(),
  assignees: z.array(z.string()).optional().default([]),
  isMilestone: z.boolean().optional().default(false),
  blockedBy: z.array(z.string()).optional().default([]),
  subtasks: z.array(subtaskInputSchema).max(50).optional().default([]),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  columnId: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  labels: z.array(z.string().trim().min(1).max(30)).max(8).optional(),
  dueDate: z.string().nullable().optional(),
  assignees: z.array(z.string()).optional(),
  completed: z.boolean().optional(),
  archived: z.boolean().optional(),
  isMilestone: z.boolean().optional(),
  blockedBy: z.array(z.string()).optional(),
  subtasks: z.array(subtaskInputSchema).max(50).optional(),
  coverImage: z.string().trim().max(500).optional(),
});

const moveTaskSchema = z.object({
  targetColumnId: z.string().min(1, 'targetColumnId is required'),
  targetPosition: z.number().int().min(0),
});

const createSubtaskSchema = z.object({
  title: z.string().trim().min(1, 'Subtask title is required').max(200),
  assignee: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

const updateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  completed: z.boolean().optional(),
  assignee: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

const duplicateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

function validateAssignees(project, assigneeIds) {
  const memberSet = new Set(project.members.map((m) => m.user.toString()));
  const uniqueIds = [...new Set(assigneeIds)];

  for (const id of uniqueIds) {
    if (!mongoose.isValidObjectId(id) || !memberSet.has(id)) {
      throw new ApiError(
        400,
        'All task assignees must be members of the project'
      );
    }
  }
  return uniqueIds;
}

function parseDueDate(rawDueDate) {
  if (rawDueDate === undefined) return undefined;
  if (rawDueDate === null || rawDueDate === '') return null;
  const parsed = new Date(rawDueDate);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, 'Invalid due date format');
  }
  return parsed;
}

function normalizeSubtask(project, st) {
  const memberSet = new Set(project.members.map((m) => m.user.toString()));
  let assignee = null;
  if (st.assignee) {
    if (!mongoose.isValidObjectId(st.assignee) || !memberSet.has(st.assignee)) {
      throw new ApiError(400, 'Subtask assignee must be a project member');
    }
    assignee = st.assignee;
  }

  return {
    ...(st._id && mongoose.isValidObjectId(st._id) ? { _id: st._id } : {}),
    title: st.title,
    completed: Boolean(st.completed),
    assignee,
    dueDate: parseDueDate(st.dueDate) ?? null,
  };
}

async function validateBlockedBy(projectId, currentTaskId, blockedByIds) {
  const uniqueIds = [...new Set(blockedByIds)].filter(Boolean);
  if (uniqueIds.length === 0) return [];

  for (const id of uniqueIds) {
    if (!mongoose.isValidObjectId(id)) {
      throw new ApiError(400, 'Invalid dependency task ID');
    }
    if (currentTaskId && id === currentTaskId.toString()) {
      throw new ApiError(400, 'A task cannot depend on itself');
    }
  }

  const projectTasks = await Task.find({ project: projectId }).select('_id blockedBy');
  const taskMap = new Map(
    projectTasks.map((t) => [t._id.toString(), (t.blockedBy || []).map((b) => b.toString())])
  );

  for (const id of uniqueIds) {
    if (!taskMap.has(id)) {
      throw new ApiError(400, 'All task dependencies must belong to this project');
    }
  }

  if (currentTaskId) {
    const targetId = currentTaskId.toString();
    const visited = new Set();
    const queue = [...uniqueIds];

    while (queue.length > 0) {
      const nodeId = queue.shift();
      if (nodeId === targetId) {
        throw new ApiError(400, 'Circular task dependency detected');
      }
      if (visited.has(nodeId)) continue;
      visited.add(nodeId);
      const parents = taskMap.get(nodeId) || [];
      for (const parentId of parents) {
        queue.push(parentId);
      }
    }
  }

  return uniqueIds;
}

async function populateTask(taskId) {
  return Task.findById(taskId)
    .populate('assignees', 'name email avatarColor avatarUrl')
    .populate('createdBy', 'name email avatarColor avatarUrl')
    .populate('blockedBy', 'title completed columnId')
    .populate('subtasks.assignee', 'name email avatarColor avatarUrl')
    .populate('attachments.uploadedBy', 'name email avatarColor avatarUrl');
}

export async function getTaskWithAccess(taskId, userId) {
  if (!mongoose.isValidObjectId(taskId)) {
    throw new ApiError(400, 'Invalid task ID');
  }

  const task = await Task.findById(taskId);
  if (!task) {
    throw new ApiError(404, 'Task not found');
  }

  const { project, role } = await assertProjectMembership(task.project, userId);
  return { task, project, role };
}

export const getMyTasks = asyncHandler(async (req, res) => {
  const projects = await Project.find({ 'members.user': req.user._id }).select(
    '_id title color columns'
  );
  const projectIds = projects.map((p) => p._id);

  const tasks = await Task.find({
    project: { $in: projectIds },
    assignees: req.user._id,
    archived: { $ne: true },
  })
    .populate('project', 'title color columns')
    .populate('assignees', 'name email avatarColor avatarUrl')
    .populate('createdBy', 'name email avatarColor avatarUrl')
    .populate('blockedBy', 'title completed columnId')
    .sort({ completed: 1, dueDate: 1, createdAt: -1 });

  res.json({ tasks });
});

export const createTask = asyncHandler(async (req, res) => {
  const data = parseBody(createTaskSchema, req.body);

  let targetColumnId = data.columnId;
  if (targetColumnId) {
    if (
      !mongoose.isValidObjectId(targetColumnId) ||
      !req.project.columns.id(targetColumnId)
    ) {
      throw new ApiError(400, 'Target column does not exist in this project');
    }
  } else {
    const sortedColumns = [...req.project.columns].sort(
      (a, b) => a.position - b.position
    );
    targetColumnId = sortedColumns[0]?._id?.toString();
  }

  if (!targetColumnId) {
    throw new ApiError(400, 'Project has no columns');
  }

  const validAssignees = validateAssignees(req.project, data.assignees);
  const validBlockedBy = await validateBlockedBy(
    req.project._id,
    null,
    data.blockedBy
  );
  const dueDate = parseDueDate(data.dueDate);
  const subtasks = (data.subtasks || []).map((st) =>
    normalizeSubtask(req.project, st)
  );

  const lastTask = await Task.findOne({
    project: req.project._id,
    columnId: targetColumnId,
    archived: { $ne: true },
  }).sort({ position: -1 });

  const nextPosition = lastTask ? lastTask.position + 1 : 0;

  const task = await Task.create({
    project: req.project._id,
    columnId: targetColumnId,
    position: nextPosition,
    title: data.title,
    description: data.description,
    priority: data.priority,
    labels: data.labels,
    dueDate: dueDate ?? null,
    assignees: validAssignees,
    createdBy: req.user._id,
    isMilestone: data.isMilestone,
    blockedBy: validBlockedBy,
    subtasks,
  });

  const populated = await populateTask(task._id);
  const columnTitle = req.project.columns.id(targetColumnId)?.title || 'Board';

  emitToProject(req.app.get('io'), req.project._id, 'task:created', {
    task: populated,
  });

  if (validAssignees.length > 0) {
    await createAndEmitNotifications({
      io: req.app.get('io'),
      recipientIds: validAssignees,
      senderId: req.user._id,
      type: 'task_assigned',
      projectId: req.project._id,
      taskId: task._id,
      message: `${req.user.name} assigned you to "${task.title}"`,
    });
  }

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    taskId: task._id,
    actorId: req.user._id,
    action: 'task.created',
    summary: `${req.user.name} created "${task.title}" in ${columnTitle}`,
  });

  res.status(201).json({ task: populated });
});

export const getTask = asyncHandler(async (req, res) => {
  const { task } = await getTaskWithAccess(req.params.taskId, req.user._id);
  const populated = await populateTask(task._id);
  res.json({ task: populated });
});

export const updateTask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const data = parseBody(updateTaskSchema, req.body);

  let newlyAssigned = [];
  if (data.assignees !== undefined) {
    const prevSet = new Set(task.assignees.map((id) => id.toString()));
    const validAssignees = validateAssignees(project, data.assignees);
    newlyAssigned = validAssignees.filter((id) => !prevSet.has(id));
    task.assignees = validAssignees;
  }

  let movedColumns = null;
  if (data.columnId !== undefined && data.columnId !== task.columnId.toString()) {
    if (
      !mongoose.isValidObjectId(data.columnId) ||
      !project.columns.id(data.columnId)
    ) {
      throw new ApiError(400, 'Target column does not exist in this project');
    }
    const prevColTitle = project.columns.id(task.columnId)?.title || 'Column';
    const nextColTitle = project.columns.id(data.columnId)?.title || 'Column';
    const lastTask = await Task.findOne({
      project: project._id,
      columnId: data.columnId,
      archived: { $ne: true },
    }).sort({ position: -1 });
    task.columnId = data.columnId;
    task.position = lastTask ? lastTask.position + 1 : 0;
    movedColumns = { prevColTitle, nextColTitle };
  }

  let completionChange = null;
  if (data.completed !== undefined && data.completed !== task.completed) {
    task.completed = data.completed;
    task.completedAt = data.completed ? new Date() : null;
    completionChange = data.completed ? 'completed' : 'reopened';
  }

  let archiveChange = null;
  if (data.archived !== undefined && data.archived !== task.archived) {
    task.archived = data.archived;
    task.archivedAt = data.archived ? new Date() : null;
    if (!data.archived) {
      const lastTask = await Task.findOne({
        project: project._id,
        columnId: task.columnId,
        archived: { $ne: true },
        _id: { $ne: task._id },
      }).sort({ position: -1 });
      task.position = lastTask ? lastTask.position + 1 : 0;
    }
    archiveChange = data.archived ? 'archived' : 'restored';
  }

  if (data.blockedBy !== undefined) {
    task.blockedBy = await validateBlockedBy(project._id, task._id, data.blockedBy);
  }

  if (data.subtasks !== undefined) {
    task.subtasks = data.subtasks.map((st) => normalizeSubtask(project, st));
  }

  if (data.title !== undefined) task.title = data.title;
  if (data.description !== undefined) task.description = data.description;
  if (data.priority !== undefined) task.priority = data.priority;
  if (data.labels !== undefined) task.labels = data.labels;
  if (data.dueDate !== undefined) task.dueDate = parseDueDate(data.dueDate);
  if (data.isMilestone !== undefined) task.isMilestone = data.isMilestone;
  if (data.coverImage !== undefined) task.coverImage = data.coverImage;

  await task.save();
  const populated = await populateTask(task._id);

  emitToProject(req.app.get('io'), project._id, 'task:updated', {
    task: populated,
  });

  if (newlyAssigned.length > 0) {
    await createAndEmitNotifications({
      io: req.app.get('io'),
      recipientIds: newlyAssigned,
      senderId: req.user._id,
      type: 'task_assigned',
      projectId: project._id,
      taskId: task._id,
      message: `${req.user.name} assigned you to "${task.title}"`,
    });
  }

  if (movedColumns) {
    const watchers = [
      ...task.assignees.map((id) => id.toString()),
      task.createdBy.toString(),
    ];
    await createAndEmitNotifications({
      io: req.app.get('io'),
      recipientIds: watchers,
      senderId: req.user._id,
      type: 'task_moved',
      projectId: project._id,
      taskId: task._id,
      message: `${req.user.name} moved "${task.title}" from ${movedColumns.prevColTitle} to ${movedColumns.nextColTitle}`,
    });

    await recordActivity({
      io: req.app.get('io'),
      projectId: project._id,
      taskId: task._id,
      actorId: req.user._id,
      action: 'task.moved',
      summary: `${req.user.name} moved "${task.title}" from ${movedColumns.prevColTitle} to ${movedColumns.nextColTitle}`,
    });
  }

  if (completionChange) {
    await recordActivity({
      io: req.app.get('io'),
      projectId: project._id,
      taskId: task._id,
      actorId: req.user._id,
      action: completionChange === 'completed' ? 'task.completed' : 'task.reopened',
      summary:
        completionChange === 'completed'
          ? `${req.user.name} marked "${task.title}" complete`
          : `${req.user.name} reopened "${task.title}"`,
    });
  }

  if (archiveChange) {
    await recordActivity({
      io: req.app.get('io'),
      projectId: project._id,
      taskId: task._id,
      actorId: req.user._id,
      action: archiveChange === 'archived' ? 'task.archived' : 'task.restored',
      summary:
        archiveChange === 'archived'
          ? `${req.user.name} archived "${task.title}"`
          : `${req.user.name} restored "${task.title}" from archive`,
    });
  }

  if (!movedColumns && !completionChange && !archiveChange) {
    await recordActivity({
      io: req.app.get('io'),
      projectId: project._id,
      taskId: task._id,
      actorId: req.user._id,
      action: 'task.updated',
      summary: `${req.user.name} updated "${task.title}"`,
    });
  }

  res.json({ task: populated });
});

export const moveTask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const { targetColumnId, targetPosition } = parseBody(
    moveTaskSchema,
    req.body
  );

  if (
    !mongoose.isValidObjectId(targetColumnId) ||
    !project.columns.id(targetColumnId)
  ) {
    throw new ApiError(400, 'Target column does not exist in this project');
  }

  const sourceColumnId = task.columnId.toString();
  const sameColumn = sourceColumnId === targetColumnId;

  const bulkOps = [];
  const updatedPositions = [];

  if (sameColumn) {
    const columnTasks = await Task.find({
      project: project._id,
      columnId: sourceColumnId,
      archived: { $ne: true },
    }).sort({ position: 1, createdAt: 1 });

    const remaining = columnTasks.filter(
      (t) => t._id.toString() !== task._id.toString()
    );
    const clampedIndex = Math.min(targetPosition, remaining.length);
    remaining.splice(clampedIndex, 0, task);

    remaining.forEach((item, idx) => {
      bulkOps.push({
        updateOne: {
          filter: { _id: item._id },
          update: { $set: { position: idx } },
        },
      });
      updatedPositions.push({
        _id: item._id.toString(),
        columnId: sourceColumnId,
        position: idx,
      });
    });
  } else {
    const [sourceTasks, targetTasks] = await Promise.all([
      Task.find({
        project: project._id,
        columnId: sourceColumnId,
        archived: { $ne: true },
      }).sort({ position: 1, createdAt: 1 }),
      Task.find({
        project: project._id,
        columnId: targetColumnId,
        archived: { $ne: true },
      }).sort({ position: 1, createdAt: 1 }),
    ]);

    const nextSource = sourceTasks.filter(
      (t) => t._id.toString() !== task._id.toString()
    );
    nextSource.forEach((item, idx) => {
      bulkOps.push({
        updateOne: {
          filter: { _id: item._id },
          update: { $set: { position: idx } },
        },
      });
      updatedPositions.push({
        _id: item._id.toString(),
        columnId: sourceColumnId,
        position: idx,
      });
    });

    const nextTarget = targetTasks.filter(
      (t) => t._id.toString() !== task._id.toString()
    );
    const clampedIndex = Math.min(targetPosition, nextTarget.length);
    nextTarget.splice(clampedIndex, 0, task);

    nextTarget.forEach((item, idx) => {
      bulkOps.push({
        updateOne: {
          filter: { _id: item._id },
          update: { $set: { columnId: targetColumnId, position: idx } },
        },
      });
      updatedPositions.push({
        _id: item._id.toString(),
        columnId: targetColumnId,
        position: idx,
      });
    });
  }

  if (bulkOps.length > 0) {
    await Task.bulkWrite(bulkOps);
  }

  const populated = await populateTask(task._id);

  emitToProject(req.app.get('io'), project._id, 'task:moved', {
    task: populated,
    updatedPositions,
  });

  if (!sameColumn) {
    const sourceTitle = project.columns.id(sourceColumnId)?.title || 'Column';
    const targetTitle = project.columns.id(targetColumnId)?.title || 'Column';
    const watchers = [
      ...task.assignees.map((id) => id.toString()),
      task.createdBy.toString(),
    ];

    await createAndEmitNotifications({
      io: req.app.get('io'),
      recipientIds: watchers,
      senderId: req.user._id,
      type: 'task_moved',
      projectId: project._id,
      taskId: task._id,
      message: `${req.user.name} moved "${task.title}" from ${sourceTitle} to ${targetTitle}`,
    });

    await recordActivity({
      io: req.app.get('io'),
      projectId: project._id,
      taskId: task._id,
      actorId: req.user._id,
      action: 'task.moved',
      summary: `${req.user.name} moved "${task.title}" from ${sourceTitle} to ${targetTitle}`,
    });
  }

  res.json({ task: populated, updatedPositions });
});

export const duplicateTask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const { title } = parseBody(duplicateTaskSchema, req.body || {});

  const lastTask = await Task.findOne({
    project: project._id,
    columnId: task.columnId,
    archived: { $ne: true },
  }).sort({ position: -1 });

  const duplicate = await Task.create({
    project: project._id,
    columnId: task.columnId,
    position: lastTask ? lastTask.position + 1 : 0,
    title: title || `${task.title} (Copy)`.slice(0, 200),
    description: task.description,
    priority: task.priority,
    labels: [...(task.labels || [])],
    dueDate: task.dueDate,
    assignees: [...(task.assignees || [])],
    createdBy: req.user._id,
    isMilestone: task.isMilestone,
    blockedBy: [...(task.blockedBy || [])],
    subtasks: (task.subtasks || []).map((st) => ({
      title: st.title,
      completed: false,
      assignee: st.assignee || null,
      dueDate: st.dueDate || null,
    })),
  });

  const populated = await populateTask(duplicate._id);
  emitToProject(req.app.get('io'), project._id, 'task:created', {
    task: populated,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    taskId: duplicate._id,
    actorId: req.user._id,
    action: 'task.duplicated',
    summary: `${req.user.name} duplicated "${task.title}" as "${duplicate.title}"`,
  });

  res.status(201).json({ task: populated });
});

export const addSubtask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const data = parseBody(createSubtaskSchema, req.body);
  const normalized = normalizeSubtask(project, data);

  task.subtasks.push(normalized);
  await task.save();

  const populated = await populateTask(task._id);
  emitToProject(req.app.get('io'), project._id, 'task:updated', {
    task: populated,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    taskId: task._id,
    actorId: req.user._id,
    action: 'subtask.added',
    summary: `${req.user.name} added subtask "${normalized.title}"`,
  });

  res.status(201).json({ task: populated });
});

export const updateSubtask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const { subtaskId } = req.params;
  if (!mongoose.isValidObjectId(subtaskId)) {
    throw new ApiError(400, 'Invalid subtask ID');
  }

  const subtask = task.subtasks.id(subtaskId);
  if (!subtask) {
    throw new ApiError(404, 'Subtask not found');
  }

  const data = parseBody(updateSubtaskSchema, req.body);
  const wasCompleted = subtask.completed;

  if (data.title !== undefined) subtask.title = data.title;
  if (data.completed !== undefined) subtask.completed = data.completed;
  if (data.assignee !== undefined) {
    const normalized = normalizeSubtask(project, {
      title: subtask.title,
      assignee: data.assignee,
    });
    subtask.assignee = normalized.assignee;
  }
  if (data.dueDate !== undefined) {
    subtask.dueDate = parseDueDate(data.dueDate) ?? null;
  }

  await task.save();
  const populated = await populateTask(task._id);
  emitToProject(req.app.get('io'), project._id, 'task:updated', {
    task: populated,
  });

  if (data.completed !== undefined && data.completed !== wasCompleted) {
    await recordActivity({
      io: req.app.get('io'),
      projectId: project._id,
      taskId: task._id,
      actorId: req.user._id,
      action: data.completed ? 'subtask.completed' : 'subtask.reopened',
      summary: data.completed
        ? `${req.user.name} completed subtask "${subtask.title}"`
        : `${req.user.name} reopened subtask "${subtask.title}"`,
    });
  }

  res.json({ task: populated });
});

export const deleteSubtask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const { subtaskId } = req.params;
  if (!mongoose.isValidObjectId(subtaskId)) {
    throw new ApiError(400, 'Invalid subtask ID');
  }

  const subtask = task.subtasks.id(subtaskId);
  if (!subtask) {
    throw new ApiError(404, 'Subtask not found');
  }

  const removedTitle = subtask.title;
  subtask.deleteOne();
  await task.save();

  const populated = await populateTask(task._id);
  emitToProject(req.app.get('io'), project._id, 'task:updated', {
    task: populated,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    taskId: task._id,
    actorId: req.user._id,
    action: 'subtask.deleted',
    summary: `${req.user.name} removed subtask "${removedTitle}"`,
  });

  res.json({ task: populated });
});

export const addAttachment = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );

  if (!req.file) {
    throw new ApiError(400, 'Please select a file to upload');
  }

  const url = `/uploads/${req.file.filename}`;
  const attachment = {
    filename: req.file.filename,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
    url,
    uploadedBy: req.user._id,
  };

  task.attachments.push(attachment);
  const shouldSetCover =
    req.body?.setAsCover === 'true' && req.file.mimetype.startsWith('image/');
  if (shouldSetCover) {
    task.coverImage = url;
  }

  await task.save();
  const populated = await populateTask(task._id);
  emitToProject(req.app.get('io'), project._id, 'task:updated', {
    task: populated,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    taskId: task._id,
    actorId: req.user._id,
    action: 'attachment.added',
    summary: `${req.user.name} attached "${req.file.originalname}"`,
  });

  res.status(201).json({ task: populated });
});

export const deleteAttachment = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const { attachmentId } = req.params;
  if (!mongoose.isValidObjectId(attachmentId)) {
    throw new ApiError(400, 'Invalid attachment ID');
  }

  const attachment = task.attachments.id(attachmentId);
  if (!attachment) {
    throw new ApiError(404, 'Attachment not found');
  }

  const removedName = attachment.originalName;
  const removedUrl = attachment.url;
  attachment.deleteOne();
  if (task.coverImage === removedUrl) {
    task.coverImage = '';
  }

  await task.save();
  removeUploadFile(removedUrl);

  const populated = await populateTask(task._id);
  emitToProject(req.app.get('io'), project._id, 'task:updated', {
    task: populated,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    taskId: task._id,
    actorId: req.user._id,
    action: 'attachment.deleted',
    summary: `${req.user.name} removed attachment "${removedName}"`,
  });

  res.json({ task: populated });
});

export const getTaskActivities = asyncHandler(async (req, res) => {
  const { task } = await getTaskWithAccess(req.params.taskId, req.user._id);
  const activities = await Activity.find({ task: task._id })
    .populate('actor', 'name email avatarColor avatarUrl')
    .sort({ createdAt: -1 })
    .limit(50);

  res.json({ activities });
});

export const deleteTask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );

  for (const att of task.attachments || []) {
    removeUploadFile(att.url);
  }

  const taskTitle = task.title;

  await Promise.all([
    Task.updateMany(
      { project: project._id, blockedBy: task._id },
      { $pull: { blockedBy: task._id } }
    ),
    Comment.deleteMany({ task: task._id }),
    Notification.deleteMany({ task: task._id }),
    Activity.deleteMany({ task: task._id }),
    task.deleteOne(),
  ]);

  emitToProject(req.app.get('io'), project._id, 'task:deleted', {
    taskId: task._id.toString(),
    columnId: task.columnId.toString(),
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    actorId: req.user._id,
    action: 'task.deleted',
    summary: `${req.user.name} deleted "${taskTitle}"`,
  });

  res.json({ message: 'Task deleted successfully' });
});
