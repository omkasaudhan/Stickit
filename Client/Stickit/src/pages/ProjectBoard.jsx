import {
  ArrowLeft,
  Loader2,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api/Axios';
import Avatar from '../components/Avatar';
import KanbanBoard from '../components/KanbanBoard';
import NavBar from '../components/NavBar';
import TaskModal from '../components/TaskModal';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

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
  const [currentUserRole, setCurrentUserRole] = useState('member');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const selectedTaskId = searchParams.get('task');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  // Team modal state
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [teamError, setTeamError] = useState('');
  const [confirmProjectDelete, setConfirmProjectDelete] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get(`/projects/${projectId}`)
      .then(({ data }) => {
        if (active) {
          setProject(data.project);
          setTasks(data.tasks || []);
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
      setTasks((prev) =>
        prev.some((t) => t._id === task._id) ? prev : [...prev, task]
      );
    };

    const handleTaskUpdated = ({ task }) => {
      setTasks((prev) => prev.map((t) => (t._id === task._id ? task : t)));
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

  // Search users inside Team modal
  useEffect(() => {
    if (!showTeamModal) return undefined;
    let active = true;

    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/auth/users/search', {
          params: { q: memberSearch },
        });
        if (active) setUserResults(data.users || []);
      } catch {
        // Ignore search errors
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [memberSearch, showTeamModal]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !(task.description || '').toLowerCase().includes(q)
      ) {
        return false;
      }

      if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
        return false;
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
  }, [tasks, searchQuery, priorityFilter, assigneeFilter, user?._id]);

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

  async function handleMoveTask(taskId, targetColumnId, targetPosition) {
    const snapshot = tasks;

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

  async function handleInviteMember(targetUserId) {
    setTeamError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/members`, {
        userId: targetUserId,
        role: 'member',
      });
      setProject(data.project);
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to add member');
    }
  }

  async function handleRoleChange(memberId, role) {
    setTeamError('');
    try {
      const { data } = await api.patch(
        `/projects/${projectId}/members/${memberId}`,
        { role }
      );
      setProject(data.project);
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to update role');
    }
  }

  async function handleRemoveMember(memberId) {
    setTeamError('');
    try {
      const { data } = await api.delete(
        `/projects/${projectId}/members/${memberId}`
      );
      if (memberId === user?._id) {
        navigate('/');
      } else {
        setProject(data.project);
      }
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to remove member');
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

  const existingMemberIds = new Set(
    (project.members || []).map((m) => m.user._id)
  );
  const canManageTeam = ['owner', 'admin'].includes(currentUserRole);

  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />

      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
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

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tasks..."
                className="w-44 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-indigo-500"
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
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-indigo-500"
            >
              <option value="all">All priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <button
              type="button"
              onClick={() => setShowTeamModal(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:text-indigo-600"
            >
              <div className="flex -space-x-1.5">
                {(project.members || []).slice(0, 3).map((m) => (
                  <Avatar key={m.user._id} user={m.user} size="xs" />
                ))}
              </div>
              <Users className="h-4 w-4" />
              <span>Team ({project.members?.length || 1})</span>
            </button>

            {currentUserRole === 'owner' && (
              <button
                type="button"
                onClick={() => setConfirmProjectDelete(true)}
                title="Delete project"
                className="rounded-lg border border-rose-200 p-2 text-rose-600 transition hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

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
        <KanbanBoard
          columns={project.columns}
          tasks={filteredTasks}
          allTasks={tasks}
          onCreateTask={handleCreateTask}
          onMoveTask={handleMoveTask}
          onSelectTask={openTaskModal}
          onAddColumn={handleAddColumn}
          onRenameColumn={handleRenameColumn}
          onDeleteColumn={handleDeleteColumn}
        />
      </main>

      {selectedTask && (
        <TaskModal
          key={selectedTask._id}
          task={selectedTask}
          project={project}
          currentUserRole={currentUserRole}
          onClose={closeTaskModal}
          onTaskUpdated={(updated) =>
            setTasks((prev) =>
              prev.map((t) => (t._id === updated._id ? updated : t))
            )
          }
          onTaskDeleted={(deletedId) =>
            setTasks((prev) => prev.filter((t) => t._id !== deletedId))
          }
          onCommentCountChange={(taskId, count) =>
            setTasks((prev) =>
              prev.map((t) =>
                t._id === taskId ? { ...t, commentCount: count } : t
              )
            )
          }
        />
      )}

      {/* Team Members Modal */}
      {showTeamModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setShowTeamModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Project Team ({project.members?.length || 1})
              </h2>
              <button
                type="button"
                onClick={() => setShowTeamModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {teamError && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {teamError}
              </div>
            )}

            {canManageTeam && (
              <div className="mb-5">
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Invite Teammate
                </label>
                <div className="relative">
                  <UserPlus className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search registered users by name or email..."
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                {userResults.filter((u) => !existingMemberIds.has(u._id))
                  .length > 0 && (
                  <div className="mt-2 max-h-36 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {userResults
                      .filter((u) => !existingMemberIds.has(u._id))
                      .map((candidate) => (
                        <div
                          key={candidate._id}
                          className="flex items-center justify-between px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <Avatar user={candidate} size="xs" />
                            <div>
                              <p className="text-sm font-medium text-slate-800">
                                {candidate.name}
                              </p>
                              <p className="text-xs text-slate-400">
                                {candidate.email}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleInviteMember(candidate._id)}
                            className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            + Invite
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            <div className="max-h-64 space-y-2 overflow-y-auto">
              {(project.members || []).map((m) => {
                const isSelf = m.user._id === user?._id;
                const isOwner = m.role === 'owner';

                return (
                  <div
                    key={m.user._id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar user={m.user} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {m.user.name} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {m.user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {currentUserRole === 'owner' && !isOwner ? (
                        <select
                          value={m.role}
                          onChange={(e) =>
                            handleRoleChange(m.user._id, e.target.value)
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium capitalize text-slate-700"
                        >
                          <option value="member">member</option>
                          <option value="admin">admin</option>
                        </select>
                      ) : (
                        <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-700">
                          {m.role}
                        </span>
                      )}

                      {!isOwner && (canManageTeam || isSelf) && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.user._id)}
                          className="rounded-md px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          {isSelf ? 'Leave' : 'Remove'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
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
