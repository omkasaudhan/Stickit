import mongoose from 'mongoose';
import { z } from 'zod';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { Task } from '../models/Task.js';
import { assertProjectMembership } from '../middleware/projectAccess.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createAndEmitNotifications,
  emitToProject,
} from '../utils/notifications.js';
import { parseBody } from '../utils/validate.js';

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(200),
  description: z.string().trim().max(5000).optional().default(''),
  columnId: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  labels: z.array(z.string().trim().min(1).max(30)).max(8).optional().default([]),
  dueDate: z.string().nullable().optional(),
  assignees: z.array(z.string()).optional().default([]),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  columnId: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  labels: z.array(z.string().trim().min(1).max(30)).max(8).optional(),
  dueDate: z.string().nullable().optional(),
  assignees: z.array(z.string()).optional(),
});

const moveTaskSchema = z.object({
  targetColumnId: z.string().min(1, 'targetColumnId is required'),
  targetPosition: z.number().int().min(0),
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

async function populateTask(taskId) {
  return Task.findById(taskId)
    .populate('assignees', 'name email avatarColor avatarUrl')
    .populate('createdBy', 'name email avatarColor avatarUrl');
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
  const dueDate = parseDueDate(data.dueDate);

  const lastTask = await Task.findOne({
    project: req.project._id,
    columnId: targetColumnId,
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
  });

  const populated = await populateTask(task._id);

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

  if (data.columnId !== undefined && data.columnId !== task.columnId.toString()) {
    if (
      !mongoose.isValidObjectId(data.columnId) ||
      !project.columns.id(data.columnId)
    ) {
      throw new ApiError(400, 'Target column does not exist in this project');
    }
    const lastTask = await Task.findOne({
      project: project._id,
      columnId: data.columnId,
    }).sort({ position: -1 });
    task.columnId = data.columnId;
    task.position = lastTask ? lastTask.position + 1 : 0;
  }

  if (data.title !== undefined) task.title = data.title;
  if (data.description !== undefined) task.description = data.description;
  if (data.priority !== undefined) task.priority = data.priority;
  if (data.labels !== undefined) task.labels = data.labels;
  if (data.dueDate !== undefined) task.dueDate = parseDueDate(data.dueDate);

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
      Task.find({ project: project._id, columnId: sourceColumnId }).sort({
        position: 1,
        createdAt: 1,
      }),
      Task.find({ project: project._id, columnId: targetColumnId }).sort({
        position: 1,
        createdAt: 1,
      }),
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

  res.json({ task: populated, updatedPositions });
});

export const deleteTask = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );

  await Promise.all([
    Comment.deleteMany({ task: task._id }),
    Notification.deleteMany({ task: task._id }),
    task.deleteOne(),
  ]);

  emitToProject(req.app.get('io'), project._id, 'task:deleted', {
    taskId: task._id.toString(),
    columnId: task.columnId.toString(),
  });

  res.json({ message: 'Task deleted successfully' });
});
