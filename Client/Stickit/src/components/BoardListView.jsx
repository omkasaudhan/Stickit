import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Diamond,
  Lock,
  MessageSquare,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatShortDate, getStartOfTodayMs } from '../utils/dates';
import { getLabelBadgeStyle } from '../utils/labels';
import Avatar from './Avatar';

const PRIORITY_STYLES = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-sky-50 text-sky-700',
  high: 'bg-amber-50 text-amber-700',
  urgent: 'bg-rose-50 text-rose-700',
};

export default function BoardListView({
  columns,
  tasks,
  labelPalette = [],
  onSelectTask,
  onToggleComplete,
  onChangeColumn,
}) {
  const [startOfToday] = useState(() => getStartOfTodayMs());

  const sortedColumns = useMemo(
    () => [...(columns || [])].sort((a, b) => a.position - b.position),
    [columns]
  );

  const grouped = useMemo(() => {
    const map = new Map();
    sortedColumns.forEach((c) => map.set(c._id, []));
    for (const task of tasks) {
      if (map.has(task.columnId)) {
        map.get(task.columnId).push(task);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.position - b.position);
    }
    return map;
  }, [sortedColumns, tasks]);

  return (
    <div className="space-y-5 pb-8">
      {sortedColumns.map((col) => {
        const colTasks = grouped.get(col._id) || [];
        return (
          <section
            key={col._id}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-800">{col.title}</h3>
                <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {colTasks.length}
                </span>
              </div>
            </div>

            {colTasks.length === 0 ? (
              <div className="px-4 py-5 text-xs text-slate-400">
                No matching tasks in this section.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Task</th>
                      <th className="px-3 py-2.5">Column</th>
                      <th className="px-3 py-2.5">Priority</th>
                      <th className="px-3 py-2.5">Due Date</th>
                      <th className="px-3 py-2.5">Assignees</th>
                      <th className="px-4 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {colTasks.map((task) => {
                      const isOverdue =
                        !task.completed &&
                        task.dueDate &&
                        new Date(task.dueDate).getTime() < startOfToday;
                      const subtasks = task.subtasks || [];
                      const doneSubtasks = subtasks.filter((s) => s.completed).length;
                      const isBlocked = (task.blockedBy || []).some(
                        (b) => !b.completed
                      );

                      return (
                        <tr
                          key={task._id}
                          className="transition hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => onToggleComplete(task)}
                                className="shrink-0 text-slate-300 hover:text-emerald-600"
                              >
                                {task.completed ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                ) : (
                                  <Circle className="h-4 w-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectTask(task)}
                                className="flex min-w-0 items-center gap-1.5 text-left"
                              >
                                {task.isMilestone && (
                                  <Diamond className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                )}
                                {isBlocked && (
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                                )}
                                <span
                                  className={`truncate font-medium ${
                                    task.completed
                                      ? 'text-slate-400 line-through'
                                      : 'text-slate-900 hover:text-indigo-600'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </button>
                              <div className="hidden flex-wrap gap-1 md:flex">
                                {(task.labels || []).slice(0, 2).map((label) => (
                                  <span
                                    key={label}
                                    style={getLabelBadgeStyle(label, labelPalette)}
                                    className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
                                  >
                                    {label}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={task.columnId}
                              onChange={(e) =>
                                onChangeColumn(task._id, e.target.value)
                              }
                              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
                            >
                              {sortedColumns.map((optionCol) => (
                                <option key={optionCol._id} value={optionCol._id}>
                                  {optionCol.title}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                PRIORITY_STYLES[task.priority] ||
                                PRIORITY_STYLES.medium
                              }`}
                            >
                              {task.priority}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {task.dueDate ? (
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  isOverdue
                                    ? 'font-semibold text-rose-600'
                                    : 'text-slate-600'
                                }`}
                              >
                                <Calendar className="h-3.5 w-3.5" />
                                {formatShortDate(task.dueDate)}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex -space-x-1.5">
                              {(task.assignees || []).slice(0, 3).map((a) => (
                                <Avatar key={a._id} user={a} size="xs" />
                              ))}
                              {(task.assignees?.length || 0) === 0 && (
                                <span className="text-xs text-slate-400">
                                  Unassigned
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs text-slate-500">
                            <div className="inline-flex items-center gap-2.5">
                              {subtasks.length > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <CheckSquare className="h-3.5 w-3.5" />
                                  {doneSubtasks}/{subtasks.length}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <MessageSquare className="h-3.5 w-3.5" />
                                {task.commentCount ?? 0}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
