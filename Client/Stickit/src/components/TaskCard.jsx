import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Diamond,
  Lock,
  MessageSquare,
  Paperclip,
} from 'lucide-react';
import { useState } from 'react';
import { resolveAssetUrl } from '../utils/assets';
import { formatShortDate, getStartOfTodayMs } from '../utils/dates';
import { getLabelBadgeStyle } from '../utils/labels';
import Avatar from './Avatar';

const PRIORITY_STYLES = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-sky-50 text-sky-700',
  high: 'bg-amber-50 text-amber-700',
  urgent: 'bg-rose-50 text-rose-700',
};

export default function TaskCard({
  task,
  labelPalette = [],
  onClick,
  onToggleComplete,
  isOverlay = false,
}) {
  const [startOfToday] = useState(() => getStartOfTodayMs());

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task._id,
    data: { type: 'task', task },
    disabled: isOverlay,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const isOverdue =
    !task.completed &&
    task.dueDate &&
    new Date(task.dueDate).getTime() < startOfToday;

  const subtasks = task.subtasks || [];
  const completedSubtasks = subtasks.filter((s) => s.completed).length;
  const incompleteBlockers = (task.blockedBy || []).filter((b) => !b.completed);
  const coverSrc = resolveAssetUrl(task.coverImage);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onClick?.(task)}
      className={`group cursor-pointer overflow-hidden rounded-xl border bg-white shadow-xs transition select-none ${
        isDragging
          ? 'border-indigo-300 opacity-40'
          : isOverlay
          ? 'rotate-1 border-indigo-400 shadow-xl'
          : task.completed
          ? 'border-slate-200 bg-slate-50/70 opacity-85 hover:border-indigo-300'
          : 'border-slate-200 hover:border-indigo-300 hover:shadow-sm'
      }`}
    >
      {coverSrc && (
        <div className="h-28 w-full overflow-hidden border-b border-slate-100 bg-slate-100">
          <img
            src={coverSrc}
            alt={task.title}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="p-3.5">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
              PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.medium
            }`}
          >
            {task.priority}
          </span>

          {task.isMilestone && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
              <Diamond className="h-3 w-3" />
              Milestone
            </span>
          )}

          {incompleteBlockers.length > 0 && (
            <span
              title={`Blocked by ${incompleteBlockers.length} incomplete task(s)`}
              className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
            >
              <Lock className="h-3 w-3" />
              Blocked
            </span>
          )}

          {(task.labels || []).slice(0, 3).map((label) => (
            <span
              key={label}
              style={getLabelBadgeStyle(label, labelPalette)}
              className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
            >
              {label}
            </span>
          ))}
        </div>

        <div className="flex items-start gap-2">
          {onToggleComplete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleComplete(task);
              }}
              title={task.completed ? 'Mark incomplete' : 'Mark complete'}
              className="mt-0.5 shrink-0 text-slate-300 transition hover:text-emerald-600"
            >
              {task.completed ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Circle className="h-4 w-4" />
              )}
            </button>
          )}

          <h4
            className={`text-sm font-medium leading-snug ${
              task.completed
                ? 'text-slate-400 line-through'
                : 'text-slate-900 group-hover:text-indigo-700'
            }`}
          >
            {task.title}
          </h4>
        </div>

        {subtasks.length > 0 && (
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{
                  width: `${Math.round((completedSubtasks / subtasks.length) * 100)}%`,
                }}
              />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <CheckSquare className="h-3 w-3" />
              {completedSubtasks}/{subtasks.length}
            </span>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs text-slate-400">
            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                  isOverdue ? 'bg-rose-50 font-medium text-rose-600' : ''
                }`}
              >
                <Calendar className="h-3 w-3" />
                {formatShortDate(task.dueDate)}
              </span>
            )}

            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" />
              {task.commentCount ?? 0}
            </span>

            {(task.attachments?.length || 0) > 0 && (
              <span className="inline-flex items-center gap-1">
                <Paperclip className="h-3.5 w-3.5" />
                {task.attachments.length}
              </span>
            )}
          </div>

          <div className="flex -space-x-1.5">
            {(task.assignees || []).slice(0, 3).map((assignee) => (
              <Avatar key={assignee._id} user={assignee} size="xs" />
            ))}
            {(task.assignees?.length || 0) > 3 && (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700 ring-2 ring-white">
                +{task.assignees.length - 3}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
