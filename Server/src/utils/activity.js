import { Activity } from '../models/Activity.js';
import { emitToProject } from './notifications.js';

/**
 * Persists a project/task activity event and broadcasts it to the project room.
 */
export async function recordActivity({
  io = null,
  projectId,
  taskId = null,
  actorId,
  action,
  summary,
  metadata = {},
}) {
  if (!projectId || !actorId || !action || !summary) return null;

  const activity = await Activity.create({
    project: projectId,
    task: taskId,
    actor: actorId,
    action,
    summary,
    metadata,
  });

  const populated = await Activity.findById(activity._id)
    .populate('actor', 'name email avatarColor avatarUrl')
    .populate('task', 'title');

  emitToProject(io, projectId, 'activity:created', {
    activity: populated,
  });

  return populated;
}
