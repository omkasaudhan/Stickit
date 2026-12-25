import {
  Calendar,
  CheckCircle2,
  Circle,
  Diamond,
  ExternalLink,
  List,
  Loader2,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/Axios';
import BoardCalendarView from '../components/BoardCalendarView';
import NavBar from '../components/NavBar';
import {
  classifyDueDate,
  formatShortDate,
  getStartOfTodayMs,
} from '../utils/dates';

const PRIORITY_BADGE = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-sky-50 text-sky-700',
  high: 'bg-amber-50 text-amber-700',
  urgent: 'bg-rose-50 text-rose-700',
};

export default function MyTasks() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [showCompleted, setShowCompleted] = useState(true);
  const [startOfTodayMs] = useState(() => getStartOfTodayMs());

  useEffect(() => {
    let active = true;
    api
      .get('/tasks/my')
      .then(({ data }) => {
        if (active) setTasks(data.tasks || []);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Unable to load your tasks');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const projectOptions = useMemo(() => {
    const map = new Map();
    for (const task of tasks) {
      if (task.project?._id) {
        map.set(task.project._id, task.project);
      }
    }
    return [...map.values()];
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (!showCompleted && task.completed) return false;
      if (projectFilter !== 'all' && task.project?._id !== projectFilter) {
        return false;
      }
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !(task.project?.title || '').toLowerCase().includes(q) &&
        !(task.labels || []).some((l) => l.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, showCompleted, projectFilter, searchQuery]);

  const groupedSections = useMemo(() => {
    const sections = {
      overdue: { title: 'Overdue', accent: 'text-rose-600', items: [] },
      today: { title: 'Due Today', accent: 'text-amber-600', items: [] },
      upcoming: { title: 'Upcoming', accent: 'text-indigo-600', items: [] },
      none: { title: 'No Due Date', accent: 'text-slate-600', items: [] },
      completed: { title: 'Completed', accent: 'text-emerald-600', items: [] },
    };

    for (const task of filteredTasks) {
      if (task.completed) {
        sections.completed.items.push(task);
        continue;
      }
      const bucket = classifyDueDate(task.dueDate, startOfTodayMs);
      if (bucket === 'overdue') sections.overdue.items.push(task);
      else if (bucket === 'today') sections.today.items.push(task);
      else if (bucket === 'week' || bucket === 'upcoming') {
        sections.upcoming.items.push(task);
      } else {
        sections.none.items.push(task);
      }
    }

    return Object.entries(sections).filter(([, sec]) => sec.items.length > 0);
  }, [filteredTasks, startOfTodayMs]);

  async function toggleTaskCompletion(task) {
    const nextCompleted = !task.completed;
    setTasks((prev) =>
      prev.map((t) =>
        t._id === task._id ? { ...t, completed: nextCompleted } : t
      )
    );
    try {
      const { data } = await api.patch(`/tasks/${task._id}`, {
        completed: nextCompleted,
      });
      setTasks((prev) =>
        prev.map((t) =>
          t._id === task._id ? { ...data.task, project: task.project } : t
        )
      );
    } catch {
      setTasks((prev) =>
        prev.map((t) =>
          t._id === task._id ? { ...t, completed: task.completed } : t
        )
      );
    }
  }

  function openTaskInProject(task) {
    const pid = task.project?._id || task.project;
    if (pid) {
      navigate(`/projects/${pid}?task=${task._id}`);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My Tasks</h1>
            <p className="mt-1 text-sm text-slate-500">
              All active tasks assigned to you across every Stickit project.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'calendar'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, projects, or labels..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="all">All projects</option>
            {projectOptions.map((proj) => (
              <option key={proj._id} value={proj._id}>
                {proj.title}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={showCompleted}
              onChange={(e) => setShowCompleted(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Show completed
          </label>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No matching tasks assigned to you.
          </div>
        ) : viewMode === 'calendar' ? (
          <BoardCalendarView
            tasks={filteredTasks}
            onSelectTask={openTaskInProject}
            showProjectBadge
          />
        ) : (
          <div className="space-y-6">
            {groupedSections.map(([key, section]) => (
              <section
                key={key}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                  <h2 className={`text-sm font-bold ${section.accent}`}>
                    {section.title} ({section.items.length})
                  </h2>
                </div>

                <div className="divide-y divide-slate-100">
                  {section.items.map((task) => {
                    const colName =
                      task.project?.columns?.find((c) => c._id === task.columnId)
                        ?.title || 'Board';

                    return (
                      <div
                        key={task._id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50/70"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => toggleTaskCompletion(task)}
                            title={
                              task.completed ? 'Mark incomplete' : 'Mark complete'
                            }
                            className="shrink-0 text-slate-400 transition hover:text-emerald-600"
                          >
                            {task.completed ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                            ) : (
                              <Circle className="h-5 w-5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openTaskInProject(task)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2">
                              {task.isMilestone && (
                                <Diamond className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                              )}
                              <span
                                className={`truncate text-sm font-semibold ${
                                  task.completed
                                    ? 'text-slate-400 line-through'
                                    : 'text-slate-900 hover:text-indigo-600'
                                }`}
                              >
                                {task.title}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1.5 font-medium">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{
                                    backgroundColor:
                                      task.project?.color || '#4f46e5',
                                  }}
                                />
                                {task.project?.title}
                              </span>
                              <span>•</span>
                              <span>{colName}</span>
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                              PRIORITY_BADGE[task.priority] ||
                              PRIORITY_BADGE.medium
                            }`}
                          >
                            {task.priority}
                          </span>

                          {task.dueDate && (
                            <span
                              className={`text-xs font-medium ${
                                key === 'overdue'
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {formatShortDate(task.dueDate)}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => openTaskInProject(task)}
                            title="Open on board"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
