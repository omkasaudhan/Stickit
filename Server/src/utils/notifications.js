import { Notification } from '../models/Notification.js';

export function emitToProject(io, projectId, event, payload) {
  if (!io || !projectId) return;
  io.to(`project:${projectId.toString()}`).emit(event, payload);
}

export async function createAndEmitNotifications({
  io,
  recipientIds,
  senderId,
  type,
  projectId = null,
  taskId = null,
  message,
}) {
  if (!recipientIds || recipientIds.length === 0) return [];

  const senderStr = senderId.toString();
  const uniqueRecipients = [
    ...new Set(recipientIds.map((id) => id.toString())),
  ].filter((id) => id !== senderStr);

  if (uniqueRecipients.length === 0) return [];

  const docs = uniqueRecipients.map((recipient) => ({
    recipient,
    sender: senderId,
    type,
    project: projectId,
    task: taskId,
    message,
  }));

  const created = await Notification.insertMany(docs);
  const populated = await Notification.find({
    _id: { $in: created.map((n) => n._id) },
  })
    .populate('sender', 'name email avatarColor avatarUrl')
    .populate('project', 'title color')
    .populate('task', 'title');

  if (io) {
    for (const notification of populated) {
      io.to(`user:${notification.recipient.toString()}`).emit(
        'notification:new',
        notification
      );
    }
  }

  return populated;
}
