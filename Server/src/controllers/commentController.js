import mongoose from 'mongoose';
import { z } from 'zod';
import { Comment } from '../models/Comment.js';
import { Task } from '../models/Task.js';
import { assertProjectMembership } from '../middleware/projectAccess.js';
import { getTaskWithAccess } from './taskController.js';
import { recordActivity } from '../utils/activity.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createAndEmitNotifications,
  emitToProject,
} from '../utils/notifications.js';
import { parseBody } from '../utils/validate.js';

const commentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  mentions: z.array(z.string()).optional().default([]),
});

export const listComments = asyncHandler(async (req, res) => {
  const { task } = await getTaskWithAccess(req.params.taskId, req.user._id);

  const comments = await Comment.find({ task: task._id })
    .populate('author', 'name email avatarColor avatarUrl')
    .populate('mentions', 'name email')
    .sort({ createdAt: 1 });

  res.json({ comments });
});

export const createComment = asyncHandler(async (req, res) => {
  const { task, project } = await getTaskWithAccess(
    req.params.taskId,
    req.user._id
  );
  const { content, mentions } = parseBody(commentSchema, req.body);

  await project.populate('members.user', 'name email');
  const memberIds = new Set(
    project.members.map((m) => m.user._id.toString())
  );

  // Merge explicit mention IDs + inline @Name tokens matching project members
  const lowerContent = content.toLowerCase();
  const autoMentioned = project.members
    .filter((m) => {
      const nameToken = `@${m.user.name.toLowerCase()}`;
      return lowerContent.includes(nameToken);
    })
    .map((m) => m.user._id.toString());

  const validMentions = [
    ...new Set([
      ...mentions.filter(
        (id) => mongoose.isValidObjectId(id) && memberIds.has(id)
      ),
      ...autoMentioned,
    ]),
  ];

  const comment = await Comment.create({
    task: task._id,
    project: project._id,
    author: req.user._id,
    content,
    mentions: validMentions,
  });

  const commentCount = await Comment.countDocuments({ task: task._id });
  await Task.findByIdAndUpdate(task._id, { commentCount });

  const populated = await Comment.findById(comment._id)
    .populate('author', 'name email avatarColor avatarUrl')
    .populate('mentions', 'name email');

  const io = req.app.get('io');
  emitToProject(io, project._id, 'comment:created', {
    taskId: task._id.toString(),
    comment: populated,
    commentCount,
  });

  if (validMentions.length > 0) {
    await createAndEmitNotifications({
      io,
      recipientIds: validMentions,
      senderId: req.user._id,
      type: 'mention',
      projectId: project._id,
      taskId: task._id,
      message: `${req.user.name} mentioned you in "${task.title}"`,
    });
  }

  const mentionSet = new Set(validMentions);
  const watcherIds = [
    ...task.assignees.map((id) => id.toString()),
    task.createdBy.toString(),
  ].filter((id) => !mentionSet.has(id));

  if (watcherIds.length > 0) {
    await createAndEmitNotifications({
      io,
      recipientIds: watcherIds,
      senderId: req.user._id,
      type: 'comment_added',
      projectId: project._id,
      taskId: task._id,
      message: `${req.user.name} commented on "${task.title}"`,
    });
  }

  await recordActivity({
    io,
    projectId: project._id,
    taskId: task._id,
    actorId: req.user._id,
    action: 'comment.added',
    summary: `${req.user.name} commented on "${task.title}"`,
  });

  res.status(201).json({ comment: populated, commentCount });
});

export const updateComment = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  if (!mongoose.isValidObjectId(commentId)) {
    throw new ApiError(400, 'Invalid comment ID');
  }

  const comment = await Comment.findById(commentId);
  if (!comment) {
    throw new ApiError(404, 'Comment not found');
  }

  await assertProjectMembership(comment.project, req.user._id);

  if (comment.author.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'You can only edit your own comments');
  }

  const { content } = parseBody(
    z.object({ content: z.string().trim().min(1).max(2000) }),
    req.body
  );

  comment.content = content;
  comment.editedAt = new Date();
  await comment.save();

  const populated = await Comment.findById(comment._id)
    .populate('author', 'name email avatarColor avatarUrl')
    .populate('mentions', 'name email');

  emitToProject(req.app.get('io'), comment.project, 'comment:updated', {
    taskId: comment.task.toString(),
    comment: populated,
  });

  res.json({ comment: populated });
});

export const deleteComment = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  if (!mongoose.isValidObjectId(commentId)) {
    throw new ApiError(400, 'Invalid comment ID');
  }

  const comment = await Comment.findById(commentId);
  if (!comment) {
    throw new ApiError(404, 'Comment not found');
  }

  const { role } = await assertProjectMembership(comment.project, req.user._id);
  const isAuthor = comment.author.toString() === req.user._id.toString();
  const isPrivileged = ['owner', 'admin'].includes(role);

  if (!isAuthor && !isPrivileged) {
    throw new ApiError(403, 'Insufficient permissions to delete this comment');
  }

  await comment.deleteOne();
  const commentCount = await Comment.countDocuments({ task: comment.task });
  await Task.findByIdAndUpdate(comment.task, { commentCount });

  emitToProject(req.app.get('io'), comment.project, 'comment:deleted', {
    taskId: comment.task.toString(),
    commentId: comment._id.toString(),
    commentCount,
  });

  res.json({ message: 'Comment deleted', commentCount });
});
