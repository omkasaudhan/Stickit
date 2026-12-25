import { CheckCircle2, ChevronLeft, ChevronRight, Diamond } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toDateKey } from '../utils/dates';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function BoardCalendarView({
  tasks,
  onSelectTask,
  showProjectBadge = false,
}) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [todayKey] = useState(() => toDateKey(new Date()));

  const { monthLabel, cells, unscheduledTasks, tasksByDate } = useMemo(() => {
    const firstOfMonth = new Date(cursor.year, cursor.month, 1);
    const label = firstOfMonth.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });

    const startDay = firstOfMonth.getDay();
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();

    const grid = [];
    for (let i = 0; i < startDay; i += 1) {
      grid.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateObj = new Date(cursor.year, cursor.month, d);
      grid.push({
        day: d,
        key: toDateKey(dateObj),
      });
    }
    while (grid.length % 7 !== 0) {
      grid.push(null);
    }

    const grouped = new Map();
    const undated = [];
    for (const task of tasks) {
      if (!task.dueDate) {
        undated.push(task);
        continue;
      }
      const key = toDateKey(task.dueDate);
      if (!key) {
        undated.push(task);
        continue;
      }
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(task);
    }

    return {
      monthLabel: label,
      cells: grid,
      unscheduledTasks: undated,
      tasksByDate: grouped,
    };
  }, [cursor, tasks]);

  function shiftMonth(delta) {
    setCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">{monthLabel}</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCursor({ year: now.getFullYear(), month: now.getMonth() });
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-2.5">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
          {cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="min-h-28 bg-slate-50/50" />;
            }

            const dayTasks = tasksByDate.get(cell.key) || [];
            const isToday = cell.key === todayKey;

            return (
              <div
                key={cell.key}
                className={`min-h-28 p-2 ${isToday ? 'bg-indigo-50/40' : 'bg-white'}`}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    {cell.day}
                  </span>
                </div>

                <div className="space-y-1">
                  {dayTasks.map((task) => (
                    <button
                      key={task._id}
                      type="button"
                      onClick={() => onSelectTask(task)}
                      className={`flex w-full items-center gap-1 rounded-md border px-1.5 py-1 text-left text-[11px] font-medium transition hover:border-indigo-300 ${
                        task.completed
                          ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                          : 'border-indigo-100 bg-indigo-50/70 text-slate-800 hover:bg-indigo-50'
                      }`}
                    >
                      {showProjectBadge && task.project?.color && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: task.project.color }}
                        />
                      )}
                      {task.completed && (
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />
                      )}
                      {task.isMilestone && (
                        <Diamond className="h-3 w-3 shrink-0 text-amber-500" />
                      )}
                      <span className="truncate">{task.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {unscheduledTasks.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Unscheduled Tasks ({unscheduledTasks.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {unscheduledTasks.map((task) => (
              <button
                key={task._id}
                type="button"
                onClick={() => onSelectTask(task)}
                className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium transition hover:border-indigo-300 hover:bg-indigo-50 ${
                  task.completed ? 'text-slate-400 line-through' : 'text-slate-700'
                }`}
              >
                {showProjectBadge && task.project?.color && (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: task.project.color }}
                  />
                )}
                {task.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
