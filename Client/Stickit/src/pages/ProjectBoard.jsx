import {
  Activity as ActivityIcon,
  AlertTriangle,
  Archive,
  ArrowLeft,
  BarChart3,
  Calendar,
  Kanban,
  List,
  Loader2,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api/Axios';
import ActivityDrawer from '../components/ActivityDrawer';
import ArchivedTasksModal from '../components/ArchivedTasksModal';
import Avatar from '../components/Avatar';
import BoardAnalyticsView from '../components/BoardAnalyticsView';
import BoardCalendarView from '../components/BoardCalendarView';
import BoardListView from '../components/BoardListView';
import KanbanBoard from '../components/KanbanBoard';
import NavBar from '../components/NavBar';
import ProjectSettingsModal from '../components/ProjectSettingsModal';
import TaskModal from '../components/TaskModal';
import TeamModal from '../components/TeamModal';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { classifyDueDate, getStartOfTodayMs } from '../utils/dates';

export default function ProjectBoard() {
  const { projectId } = useParams();
  return <ProjectBoardContent key={projectId} projectId={projectId} />;
}

function ProjectBoardContent({ projectId }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();

  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [currentUserRole, setCurrentUserRole] = useState('member');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  const selectedTaskId = searchParams.get('task');

  // View Mode
  const [viewMode, setViewMode] = useState('board');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [labelFilter, setLabelFilter] = useState('all');
  const [dueFilter, setDueFilter] = useState('all');
  const [showCompleted, setShowCompleted] = useState(true);
  const [startOfTodayMs] = useState(() => getStartOfTodayMs());

  // Modals / Drawers
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showArchivedModal, setShowArchivedModal] = useState(false);
  const [showActivityDrawer, setShowActivityDrawer] = useState(false);
  const [confirmProjectDelete, setConfirmProjectDelete] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get(`/projects/${projectId}`)
      .then(({ data }) => {
        if (active) {
          setProject(data.project);
          setTasks(data.tasks || []);
          setArchivedCount(data.archivedCount || 0);
          setCurrentUserRole(data.currentUserRole || 'member');
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.message || 'Unable to load this project board'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId]);

  // Join Socket.io project room & subscribe to live events
  useEffect(() => {
    if (!socket || !projectId) return undefined;

    socket.emit('project:join', projectId);

    const handleProjectUpdated = ({ project: nextProject }) => {
      if (nextProject._id === projectId) {
        setProject(nextProject);
      }
    };

    const handleProjectDeleted = ({ projectId: deletedId }) => {
      if (deletedId === projectId) {
        navigate('/');
      }
    };

    const handleTaskCreated = ({ task }) => {
      if (task.archived) return;
      setTasks((prev) =>
        prev.some((t) => t._id === task._id) ? prev : [...prev, task]
      );
    };

    const handleTaskUpdated = ({ task }) => {
      if (task.archived) {
        setTasks((prev) => prev.filter((t) => t._id !== task._id));
        return;
      }
      setTasks((prev) => {
        const exists = prev.some((t) => t._id === task._id);
        return exists
          ? prev.map((t) => (t._id === task._id ? task : t))
          : [...prev, task];
      });
    };

    const handleTaskMoved = ({ task, updatedPositions }) => {
      const posMap = new Map(
        (updatedPositions || []).map((p) => [p._id, p])
      );
      setTasks((prev) =>
        prev.map((item) => {
          if (item._id === task._id) return task;
          const posUpdate = posMap.get(item._id);
          return posUpdate
            ? {
                ...item,
                columnId: posUpdate.columnId,
                position: posUpdate.position,
              }
            : item;
        })
      );
    };

    const handleTaskDeleted = ({ taskId }) => {
      setTasks((prev) => prev.filter((t) => t._id !== taskId));
      setSearchParams((prev) => {
        if (prev.get('task') === taskId) {
          const next = new URLSearchParams(prev);
          next.delete('task');
          return next;
        }
        return prev;
      });
    };

    const handleCommentDelta = ({ taskId, commentCount }) => {
      if (commentCount === undefined) return;
      setTasks((prev) =>
        prev.map((t) => (t._id === taskId ? { ...t, commentCount } : t))
      );
    };

    socket.on('project:updated', handleProjectUpdated);
    socket.on('project:deleted', handleProjectDeleted);
    socket.on('task:created', handleTaskCreated);
    socket.on('task:updated', handleTaskUpdated);
    socket.on('task:moved', handleTaskMoved);
    socket.on('task:deleted', handleTaskDeleted);
    socket.on('comment:created', handleCommentDelta);
    socket.on('comment:deleted', handleCommentDelta);

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('project:updated', handleProjectUpdated);
      socket.off('project:deleted', handleProjectDeleted);
      socket.off('task:created', handleTaskCreated);
      socket.off('task:updated', handleTaskUpdated);
      socket.off('task:moved', handleTaskMoved);
      socket.off('task:deleted', handleTaskDeleted);
      socket.off('comment:created', handleCommentDelta);
      socket.off('comment:deleted', handleCommentDelta);
    };
  }, [socket, projectId, navigate, setSearchParams]);

  const availableLabels = useMemo(() => {
    const set = new Set();
    for (const task of tasks) {
      for (const label of task.labels || []) {
        set.add(label);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (!showCompleted && task.completed) return false;

      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !(task.description || '').toLowerCase().includes(q) &&
        !(task.labels || []).some((l) => l.toLowerCase().includes(q))
      ) {
        return false;
      }

      if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
        return false;
      }

      if (labelFilter !== 'all' && !(task.labels || []).includes(labelFilter)) {
        return false;
      }

      if (dueFilter !== 'all') {
        const bucket = classifyDueDate(task.dueDate, startOfTodayMs);
        if (dueFilter === 'overdue' && (task.completed || bucket !== 'overdue')) {
          return false;
        }
        if (dueFilter === 'today' && bucket !== 'today') {
          return false;
        }
        if (dueFilter === 'week' && bucket !== 'today' && bucket !== 'week') {
          return false;
        }
        if (dueFilter === 'none' && bucket !== 'none') {
          return false;
        }
      }

      if (assigneeFilter === 'me') {
        return (task.assignees || []).some((a) => a._id === user?._id);
      }
      if (assigneeFilter === 'unassigned') {
        return (task.assignees || []).length === 0;
      }
      if (assigneeFilter !== 'all') {
        return (task.assignees || []).some((a) => a._id === assigneeFilter);
      }

      return true;
    });
  }, [
    tasks,
    showCompleted,
    searchQuery,
    priorityFilter,
    labelFilter,
    dueFilter,
    startOfTodayMs,
    assigneeFilter,
    user?._id,
  ]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t._id === selectedTaskId) || null,
    [tasks, selectedTaskId]
  );

  function openTaskModal(task) {
    setSearchParams({ task: task._id });
  }

  function closeTaskModal() {
    if (searchParams.has('task')) {
      setSearchParams({});
    }
  }

  function warnIfBlocked(task, actionText) {
    const incomplete = (task.blockedBy || []).filter((b) => !b.completed);
    if (incomplete.length > 0) {
      const names = incomplete.map((b) => `"${b.title}"`).join(', ');
      setWarning(
        `Heads up: "${task.title}" was ${actionText} while still blocked by ${names}.`
      );
    }
  }

  async function handleCreateTask(columnId, title) {
    try {
      const { data } = await api.post(`/projects/${projectId}/tasks`, {
        columnId,
        title,
      });
      setTasks((prev) =>
        prev.some((t) => t._id === data.task._id) ? prev : [...prev, data.task]
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create task');
    }
  }

  async function handleToggleComplete(task) {
    const nextCompleted = !task.completed;
    if (nextCompleted) {
      warnIfBlocked(task, 'marked complete');
    }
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
        prev.map((t) => (t._id === task._id ? data.task : t))
      );
    } catch (err) {
      setTasks((prev) =>
        prev.map((t) =>
          t._id === task._id ? { ...t, completed: task.completed } : t
        )
      );
      setError(err.response?.data?.message || 'Failed to update task');
    }
  }

  async function handleChangeColumn(taskId, targetColumnId) {
    const task = tasks.find((t) => t._id === taskId);
    if (task && task.columnId !== targetColumnId) {
      warnIfBlocked(task, 'moved');
    }
    try {
      const { data } = await api.patch(`/tasks/${taskId}`, {
        columnId: targetColumnId,
      });
      setTasks((prev) => prev.map((t) => (t._id === taskId ? data.task : t)));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to change column');
    }
  }

  async function handleMoveTask(taskId, targetColumnId, targetPosition) {
    const snapshot = tasks;
    const movingTask = tasks.find((t) => t._id === taskId);
    if (movingTask && movingTask.columnId !== targetColumnId) {
      warnIfBlocked(movingTask, 'moved');
    }

    // Optimistic reorder matching server algorithm
    setTasks((prev) => {
      const moving = prev.find((t) => t._id === taskId);
      if (!moving) return prev;

      const sourceColId = moving.columnId;
      const sameColumn = sourceColId === targetColumnId;

      if (sameColumn) {
        const colTasks = prev
          .filter((t) => t.columnId === sourceColId && t._id !== taskId)
          .sort((a, b) => a.position - b.position);
        const clamped = Math.min(targetPosition, colTasks.length);
        colTasks.splice(clamped, 0, moving);
        const posMap = new Map(colTasks.map((t, i) => [t._id, i]));

        return prev.map((t) =>
          posMap.has(t._id) ? { ...t, position: posMap.get(t._id) } : t
        );
      }

      const sourceList = prev
        .filter((t) => t.columnId === sourceColId && t._id !== taskId)
        .sort((a, b) => a.position - b.position);
      const targetList = prev
        .filter((t) => t.columnId === targetColumnId && t._id !== taskId)
        .sort((a, b) => a.position - b.position);

      const clamped = Math.min(targetPosition, targetList.length);
      targetList.splice(clamped, 0, { ...moving, columnId: targetColumnId });

      const updates = new Map();
      sourceList.forEach((t, i) =>
        updates.set(t._id, { columnId: sourceColId, position: i })
      );
      targetList.forEach((t, i) =>
        updates.set(t._id, { columnId: targetColumnId, position: i })
      );

      return prev.map((t) =>
        updates.has(t._id) ? { ...t, ...updates.get(t._id) } : t
      );
    });

    try {
      await api.patch(`/tasks/${taskId}/move`, {
        targetColumnId,
        targetPosition,
      });
    } catch (err) {
      setTasks(snapshot);
      setError(err.response?.data?.message || 'Failed to move task');
    }
  }

  async function handleReorderColumns(columnOrder) {
    const snapshot = project;
    const orderMap = new Map(columnOrder.map((id, idx) => [id, idx]));
    setProject((prev) =>
      prev
        ? {
            ...prev,
            columns: [...prev.columns]
              .map((c) => ({
                ...c,
                position: orderMap.get(c._id) ?? c.position,
              }))
              .sort((a, b) => a.position - b.position),
          }
        : prev
    );

    try {
      const { data } = await api.patch(`/projects/${projectId}`, {
        columnOrder,
      });
      setProject(data.project);
    } catch (err) {
      setProject(snapshot);
      setError(err.response?.data?.message || 'Failed to reorder columns');
    }
  }

  async function handleAddColumn(title) {
    try {
      const { data } = await api.post(`/projects/${projectId}/columns`, {
        title,
      });
      setProject(data.project);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add column');
    }
  }

  async function handleRenameColumn(columnId, title) {
    try {
      const { data } = await api.patch(
        `/projects/${projectId}/columns/${columnId}`,
        { title }
      );
      setProject(data.project);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to rename column');
    }
  }

  async function handleDeleteColumn(columnId) {
    try {
      const { data } = await api.delete(
        `/projects/${projectId}/columns/${columnId}`
      );
      setProject(data.project);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete column');
    }
  }

  async function handleDeleteProject() {
    try {
      await api.delete(`/projects/${projectId}`);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete project');
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <NavBar />
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen bg-slate-50">
        <NavBar />
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <p className="text-base font-medium text-rose-600">
            {error || 'Project not found'}
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const canManageTeam = ['owner', 'admin'].includes(currentUserRole);

  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />

      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6">
          {/* Top Row: Title + Views + Actions */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <Link
                to="/"
                title="Back to projects"
                className="mt-0.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <div>
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: project.color || '#4f46e5' }}
                  />
                  <h1 className="text-xl font-bold text-slate-900">
                    {project.title}
                  </h1>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-600">
                    {currentUserRole}
                  </span>
                </div>
                {project.description && (
                  <p className="mt-0.5 text-sm text-slate-500">
                    {project.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* View Switcher */}
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                {[
                  { key: 'board', label: 'Board', Icon: Kanban },
                  { key: 'list', label: 'List', Icon: List },
                  { key: 'calendar', label: 'Calendar', Icon: Calendar },
                  { key: 'analytics', label: 'Analytics', Icon: BarChart3 },
                ].map((tab) => {
                  const TabIcon = tab.Icon;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setViewMode(tab.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        viewMode === tab.key
                          ? 'bg-white text-indigo-600 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <TabIcon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowActivityDrawer(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600"
              >
                <ActivityIcon className="h-3.5 w-3.5" />
                Activity
              </button>

              <button
                type="button"
                onClick={() => setShowArchivedModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600"
              >
                <Archive className="h-3.5 w-3.5" />
                Archived ({archivedCount})
              </button>

              <button
                type="button"
                onClick={() => setShowTeamModal(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:text-indigo-600"
              >
                <div className="flex -space-x-1.5">
                  {(project.members || []).slice(0, 3).map((m) => (
                    <Avatar key={m.user._id} user={m.user} size="xs" />
                  ))}
                </div>
                <Users className="h-3.5 w-3.5" />
                <span>Team ({project.members?.length || 1})</span>
              </button>

              {canManageTeam && (
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  title="Project settings"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-indigo-600"
                >
                  <Settings className="h-4 w-4" />
                </button>
              )}

              {currentUserRole === 'owner' && (
                <button
                  type="button"
                  onClick={() => setConfirmProjectDelete(true)}
                  title="Delete project"
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 transition hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Filter Toolbar (shown on Board, List, Calendar) */}
          {viewMode !== 'analytics' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter title, description, label..."
                  className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1 pr-3 pl-8 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">All assignees</option>
                <option value="me">Assigned to me</option>
                <option value="unassigned">Unassigned</option>
                {(project.members || []).map((m) => (
                  <option key={m.user._id} value={m.user._id}>
                    {m.user.name}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                value={labelFilter}
                onChange={(e) => setLabelFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">All labels</option>
                {availableLabels.map((lbl) => (
                  <option key={lbl} value={lbl}>
                    {lbl}
                  </option>
                ))}
              </select>

              <select
                value={dueFilter}
                onChange={(e) => setDueFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">All due dates</option>
                <option value="overdue">Overdue</option>
                <option value="today">Due today</option>
                <option value="week">Due this week</option>
                <option value="none">No due date</option>
              </select>

              <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => setShowCompleted(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Show completed
              </label>
            </div>
          )}
        </div>
      </div>

      {warning && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {warning}
            </span>
            <button
              type="button"
              onClick={() => setWarning('')}
              className="text-amber-600 hover:text-amber-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="text-rose-500 hover:text-rose-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {viewMode === 'board' && (
          <KanbanBoard
            columns={project.columns}
            labelPalette={project.labelPalette}
            tasks={filteredTasks}
            allTasks={tasks}
            onCreateTask={handleCreateTask}
            onMoveTask={handleMoveTask}
            onSelectTask={openTaskModal}
            onToggleComplete={handleToggleComplete}
            onAddColumn={handleAddColumn}
            onRenameColumn={handleRenameColumn}
            onDeleteColumn={handleDeleteColumn}
            onReorderColumns={handleReorderColumns}
          />
        )}

        {viewMode === 'list' && (
          <BoardListView
            columns={project.columns}
            tasks={filteredTasks}
            labelPalette={project.labelPalette}
            onSelectTask={openTaskModal}
            onToggleComplete={handleToggleComplete}
            onChangeColumn={handleChangeColumn}
          />
        )}

        {viewMode === 'calendar' && (
          <BoardCalendarView
            tasks={filteredTasks}
            onSelectTask={openTaskModal}
          />
        )}

        {viewMode === 'analytics' && (
          <BoardAnalyticsView
            projectId={project._id}
            tasks={tasks}
            columns={project.columns}
          />
        )}
      </main>

      {selectedTask && (
        <TaskModal
          key={selectedTask._id}
          task={selectedTask}
          allTasks={tasks}
          project={project}
          currentUserRole={currentUserRole}
          onClose={closeTaskModal}
          onTaskUpdated={(updated) =>
            setTasks((prev) =>
              prev.map((t) => (t._id === updated._id ? updated : t))
            )
          }
          onTaskCreated={(created) =>
            setTasks((prev) =>
              prev.some((t) => t._id === created._id) ? prev : [...prev, created]
            )
          }
          onTaskArchived={(archivedId) => {
            setTasks((prev) => prev.filter((t) => t._id !== archivedId));
            setArchivedCount((c) => c + 1);
          }}
          onTaskDeleted={(deletedId) =>
            setTasks((prev) => prev.filter((t) => t._id !== deletedId))
          }
          onProjectUpdated={(nextProject) => setProject(nextProject)}
          onSelectTaskId={(nextId) => setSearchParams({ task: nextId })}
          onCommentCountChange={(taskId, count) =>
            setTasks((prev) =>
              prev.map((t) =>
                t._id === taskId ? { ...t, commentCount: count } : t
              )
            )
          }
        />
      )}

      {showTeamModal && (
        <TeamModal
          project={project}
          currentUserId={user?._id}
          currentUserRole={currentUserRole}
          onClose={() => setShowTeamModal(false)}
          onProjectUpdated={(nextProject) => setProject(nextProject)}
          onRemovedSelf={() => navigate('/')}
        />
      )}

      {showSettingsModal && (
        <ProjectSettingsModal
          project={project}
          onClose={() => setShowSettingsModal(false)}
          onProjectUpdated={(nextProject) => setProject(nextProject)}
        />
      )}

      {showArchivedModal && (
        <ArchivedTasksModal
          project={project}
          onClose={() => setShowArchivedModal(false)}
          onRestored={(restoredTask) => {
            setTasks((prev) =>
              prev.some((t) => t._id === restoredTask._id)
                ? prev
                : [...prev, restoredTask]
            );
            setArchivedCount((c) => Math.max(0, c - 1));
          }}
          onDeleted={() => setArchivedCount((c) => Math.max(0, c - 1))}
        />
      )}

      {showActivityDrawer && (
        <ActivityDrawer
          projectId={project._id}
          onClose={() => setShowActivityDrawer(false)}
          onSelectTaskId={(taskId) => setSearchParams({ task: taskId })}
        />
      )}

      {/* Delete Project Confirmation */}
      {confirmProjectDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">
              Delete &ldquo;{project.title}&rdquo;?
            </h3>
            <p className="mt-1.5 text-sm text-slate-500">
              This removes the project board, all tasks, and all comments
              permanently.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmProjectDelete(false)}
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteProject}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
