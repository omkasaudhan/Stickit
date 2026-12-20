import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Calendar, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import Avatar from './Avatar';

const PRIORITY_STYLES = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-sky-50 text-sky-700',
  high: 'bg-amber-50 text-amber-700',
  urgent: 'bg-rose-50 text-rose-700',
};

export default function TaskCard({ task, onClick, isOverlay = false }) {
  const [startOfToday] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  });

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
    task.dueDate && new Date(task.dueDate).getTime() < startOfToday;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onClick?.(task)}
      className={`group cursor-pointer rounded-xl border bg-white p-3.5 shadow-xs transition select-none ${
        isDragging
          ? 'border-indigo-300 opacity-40'
          : isOverlay
          ? 'rotate-1 border-indigo-400 shadow-xl'
          : 'border-slate-200 hover:border-indigo-300 hover:shadow-sm'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
            PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.medium
          }`}
        >
          {task.priority}
        </span>

        {(task.labels || []).slice(0, 3).map((label) => (
          <span
            key={label}
            className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
          >
            {label}
          </span>
        ))}
      </div>

      <h4 className="text-sm font-medium leading-snug text-slate-900 group-hover:text-indigo-700">
        {task.title}
      </h4>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                isOverdue ? 'bg-rose-50 font-medium text-rose-600' : ''
              }`}
            >
              <Calendar className="h-3 w-3" />
              {new Date(task.dueDate).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
            </span>
          )}

          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5" />
            {task.commentCount ?? 0}
          </span>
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
  );
}
