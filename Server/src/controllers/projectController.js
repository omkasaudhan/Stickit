import mongoose from 'mongoose';
import { z } from 'zod';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { Project } from '../models/Projects.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createAndEmitNotifications,
  emitToProject,
} from '../utils/notifications.js';
import { parseBody } from '../utils/validate.js';

const createProjectSchema = z.object({
  title: z.string().trim().min(2, 'Project title must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).optional().default(''),
  color: z.string().trim().max(20).optional().default('#4f46e5'),
  memberIds: z.array(z.string()).optional().default([]),
});

const updateProjectSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  color: z.string().trim().max(20).optional(),
  columnOrder: z.array(z.string()).optional(),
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

export const listProjects = asyncHandler(async (req, res) => {
  const projects = await Project.find({ 'members.user': req.user._id })
    .populate('owner', 'name email avatarColor avatarUrl')
    .populate('members.user', 'name email avatarColor avatarUrl')
    .sort({ updatedAt: -1 });

  const projectIds = projects.map((p) => p._id);
  const taskStats = await Task.aggregate([
    { $match: { project: { $in: projectIds } } },
    { $group: { _id: '$project', taskCount: { $sum: 1 } } },
  ]);

  const countMap = new Map(
    taskStats.map((item) => [item._id.toString(), item.taskCount])
  );

  const enriched = projects.map((project) => ({
    ...project.toJSON(),
    taskCount: countMap.get(project._id.toString()) || 0,
  }));

  res.json({ projects: enriched });
});

export const createProject = asyncHandler(async (req, res) => {
  const { title, description, color, memberIds } = parseBody(
    createProjectSchema,
    req.body
  );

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

  const project = await Project.create({
    title,
    description,
    color,
    owner: req.user._id,
    members,
  });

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

  const populated = await populateProject(project._id);
  res.status(201).json({
    project: {
      ...populated.toJSON(),
      taskCount: 0,
    },
  });
});

export const getProjectBoard = asyncHandler(async (req, res) => {
  const populatedProject = await populateProject(req.project._id);
  const projectJson = populatedProject.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  const tasks = await Task.find({ project: req.project._id })
    .populate('assignees', 'name email avatarColor avatarUrl')
    .populate('createdBy', 'name email avatarColor avatarUrl')
    .sort({ position: 1, createdAt: 1 });

  res.json({
    project: projectJson,
    tasks,
    currentUserRole: req.memberRole,
  });
});

export const updateProject = asyncHandler(async (req, res) => {
  const { title, description, color, columnOrder } = parseBody(
    updateProjectSchema,
    req.body
  );

  if (title !== undefined) req.project.title = title;
  if (description !== undefined) req.project.description = description;
  if (color !== undefined) req.project.color = color;

  if (columnOrder && columnOrder.length > 0) {
    const orderMap = new Map(columnOrder.map((id, idx) => [id.toString(), idx]));
    req.project.columns.forEach((col) => {
      const nextPos = orderMap.get(col._id.toString());
      if (nextPos !== undefined) {
        col.position = nextPos;
      }
    });
    req.project.columns.sort((a, b) => a.position - b.position);
  }

  await req.project.save();
  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

  res.json({ project: projectJson });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const projectId = req.project._id;

  await Promise.all([
    Task.deleteMany({ project: projectId }),
    Comment.deleteMany({ project: projectId }),
    Notification.deleteMany({ project: projectId }),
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

  column.title = title;
  await req.project.save();

  const populated = await populateProject(req.project._id);
  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), req.project._id, 'project:updated', {
    project: projectJson,
  });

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
  });

  if (taskCount > 0) {
    throw new ApiError(
      400,
      'Move or delete tasks in this column before removing it'
    );
  }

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

  res.json({ project: projectJson });
});
