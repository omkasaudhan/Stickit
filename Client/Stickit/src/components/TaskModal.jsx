import {
  AtSign,
  Calendar,
  Check,
  Loader2,
  MessageSquare,
  Pencil,
  Send,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import api from '../api/Axios';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import Avatar from './Avatar';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export default function TaskModal({
  task,
  project,
  currentUserRole,
  onClose,
  onTaskUpdated,
  onTaskDeleted,
  onCommentCountChange,
}) {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [editedTitle, setEditedTitle] = useState(null);
  const [editedDescription, setEditedDescription] = useState(null);
  const title = editedTitle ?? task.title;
  const description = editedDescription ?? (task.description || '');
  const [labelInput, setLabelInput] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [mentionedIds, setMentionedIds] = useState([]);
  const [showMentionList, setShowMentionList] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [typingUsers, setTypingUsers] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    let active = true;
    api
      .get(`/tasks/${task._id}/comments`)
      .then(({ data }) => {
        if (active) setComments(data.comments || []);
      })
      .catch(() => {
        if (active) setError('Unable to load task comments');
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });

    return () => {
      active = false;
    };
  }, [task._id]);

  useEffect(() => {
    if (!socket) return undefined;

    function handleCommentCreated({ taskId, comment }) {
      if (taskId !== task._id) return;
      setComments((prev) =>
        prev.some((c) => c._id === comment._id) ? prev : [...prev, comment]
      );
    }

    function handleCommentUpdated({ taskId, comment }) {
      if (taskId !== task._id) return;
      setComments((prev) =>
        prev.map((c) => (c._id === comment._id ? comment : c))
      );
    }

    function handleCommentDeleted({ taskId, commentId }) {
      if (taskId !== task._id) return;
      setComments((prev) => prev.filter((c) => c._id !== commentId));
    }

    function handleTyping({ taskId, isTyping, user: typingUser }) {
      if (taskId !== task._id || typingUser._id === user?._id) return;
      setTypingUsers((prev) => {
        if (isTyping) {
          return prev.some((u) => u._id === typingUser._id)
            ? prev
            : [...prev, typingUser];
        }
        return prev.filter((u) => u._id !== typingUser._id);
      });
    }

    socket.on('comment:created', handleCommentCreated);
    socket.on('comment:updated', handleCommentUpdated);
    socket.on('comment:deleted', handleCommentDeleted);
    socket.on('task:typing', handleTyping);

    return () => {
      socket.off('comment:created', handleCommentCreated);
      socket.off('comment:updated', handleCommentUpdated);
      socket.off('comment:deleted', handleCommentDeleted);
      socket.off('task:typing', handleTyping);
    };
  }, [socket, task._id, user?._id]);

  async function patchTask(updates) {
    setError('');
    setSavingDetails(true);
    try {
      const { data } = await api.patch(`/tasks/${task._id}`, updates);
      onTaskUpdated(data.task);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update task');
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleSaveTextFields(e) {
    e.preventDefault();
    if (!title.trim()) return;
    await patchTask({ title: title.trim(), description });
    setEditedTitle(null);
    setEditedDescription(null);
  }

  function handleToggleAssignee(memberId) {
    const currentIds = (task.assignees || []).map((a) => a._id || a);
    const nextIds = currentIds.includes(memberId)
      ? currentIds.filter((id) => id !== memberId)
      : [...currentIds, memberId];
    patchTask({ assignees: nextIds });
  }

  async function handleAddLabel(e) {
    e.preventDefault();
    const cleaned = labelInput.trim();
    if (!cleaned) return;
    const currentLabels = task.labels || [];
    if (currentLabels.includes(cleaned)) {
      setLabelInput('');
      return;
    }
    setLabelInput('');
    await patchTask({ labels: [...currentLabels, cleaned] });
  }

  function handleRemoveLabel(labelToRemove) {
    patchTask({
      labels: (task.labels || []).filter((l) => l !== labelToRemove),
    });
  }

  function emitTypingState(isTyping) {
    if (!socket) return;
    socket.emit('task:typing', {
      projectId: project._id,
      taskId: task._id,
      isTyping,
    });
  }

  function handleCommentInputChange(value) {
    setCommentText(value);
    emitTypingState(value.trim().length > 0);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => emitTypingState(false), 1500);
  }

  function insertMention(memberUser) {
    const prefix =
      commentText.length > 0 && !commentText.endsWith(' ') ? ' ' : '';
    setCommentText((prev) => `${prev}${prefix}@${memberUser.name} `);
    setMentionedIds((prev) =>
      prev.includes(memberUser._id) ? prev : [...prev, memberUser._id]
    );
    setShowMentionList(false);
  }

  async function handlePostComment(e) {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;

    setPostingComment(true);
    setError('');
    emitTypingState(false);

    try {
      const { data } = await api.post(`/tasks/${task._id}/comments`, {
        content: trimmed,
        mentions: mentionedIds,
      });
      setComments((prev) =>
        prev.some((c) => c._id === data.comment._id)
          ? prev
          : [...prev, data.comment]
      );
      onCommentCountChange(task._id, data.commentCount);
      setCommentText('');
      setMentionedIds([]);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to post comment');
    } finally {
      setPostingComment(false);
    }
  }

  async function handleSaveEditedComment(commentId) {
    const trimmed = editingCommentText.trim();
    if (!trimmed) return;
    try {
      const { data } = await api.patch(`/comments/${commentId}`, {
        content: trimmed,
      });
      setComments((prev) =>
        prev.map((c) => (c._id === commentId ? data.comment : c))
      );
      setEditingCommentId(null);
      setEditingCommentText('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update comment');
    }
  }

  async function handleDeleteComment(commentId) {
    try {
      const { data } = await api.delete(`/comments/${commentId}`);
      setComments((prev) => prev.filter((c) => c._id !== commentId));
      onCommentCountChange(task._id, data.commentCount);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete comment');
    }
  }

  async function handleDeleteTask() {
    try {
      await api.delete(`/tasks/${task._id}`);
      onTaskDeleted(task._id);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete task');
    }
  }

  const isDirtyText =
    title.trim() !== task.title || description !== (task.description || '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: project.color || '#4f46e5' }}
            />
            <span>{project.title}</span>
            <span>/</span>
            <select
              value={task.columnId}
              onChange={(e) => patchTask({ columnId: e.target.value })}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500"
            >
              {(project.columns || [])
                .slice()
                .sort((a, b) => a.position - b.position)
                .map((col) => (
                  <option key={col._id} value={col._id}>
                    {col.title}
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="grid flex-1 gap-6 overflow-y-auto p-6 md:grid-cols-3">
          {/* Left 2 columns: Title, description, comments */}
          <div className="space-y-6 md:col-span-2">
            <form onSubmit={handleSaveTextFields} className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setEditedTitle(e.target.value)}
                className="w-full rounded-lg border border-transparent px-2 py-1 text-xl font-bold text-slate-900 outline-none transition hover:border-slate-200 focus:border-indigo-500 focus:bg-slate-50/60"
              />

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Description
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setEditedDescription(e.target.value)}
                  placeholder="Add task details, acceptance criteria, or links..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {isDirtyText && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDetails}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {savingDetails && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Save Changes
                  </button>
                </div>
              )}
            </form>

            {/* Comments Section */}
            <div className="border-t border-slate-200 pt-5">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <MessageSquare className="h-4 w-4 text-indigo-600" />
                  Discussion ({comments.length})
                </h3>
                {typingUsers.length > 0 && (
                  <span className="text-xs italic text-indigo-600">
                    {typingUsers.map((u) => u.name).join(', ')}{' '}
                    {typingUsers.length === 1 ? 'is' : 'are'} typing...
                  </span>
                )}
              </div>

              <div className="mb-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                {loadingComments ? (
                  <div className="flex justify-center py-6">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                  </div>
                ) : comments.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                    No comments yet. Start the conversation with your team!
                  </p>
                ) : (
                  comments.map((comment) => {
                    const isAuthor = comment.author?._id === user?._id;
                    const canDelete =
                      isAuthor ||
                      ['owner', 'admin'].includes(currentUserRole);

                    return (
                      <div
                        key={comment._id}
                        className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <Avatar user={comment.author} size="sm" />
                            <div>
                              <span className="text-sm font-semibold text-slate-900">
                                {comment.author?.name || 'Teammate'}
                              </span>
                              <span className="ml-2 text-xs text-slate-400">
                                {new Date(comment.createdAt).toLocaleString(
                                  undefined,
                                  {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  }
                                )}
                                {comment.editedAt ? ' (edited)' : ''}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            {isAuthor && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCommentId(comment._id);
                                  setEditingCommentText(comment.content);
                                }}
                                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteComment(comment._id)
                                }
                                className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {editingCommentId === comment._id ? (
                          <div className="mt-2.5 space-y-2 pl-9">
                            <textarea
                              rows={2}
                              value={editingCommentText}
                              onChange={(e) =>
                                setEditingCommentText(e.target.value)
                              }
                              className="w-full rounded-lg border border-indigo-300 bg-white p-2 text-sm outline-none"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSaveEditedComment(comment._id)
                                }
                                className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCommentId(null)}
                                className="rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-2 whitespace-pre-wrap pl-9 text-sm text-slate-700">
                            {comment.content}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handlePostComment} className="relative space-y-2">
                {showMentionList && (
                  <div className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Mention teammate
                    </p>
                    {(project.members || []).map((m) => (
                      <button
                        key={m.user._id}
                        type="button"
                        onClick={() => insertMention(m.user)}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-indigo-50"
                      >
                        <Avatar user={m.user} size="xs" />
                        <span className="truncate text-slate-800">
                          {m.user.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={commentText}
                  onChange={(e) => handleCommentInputChange(e.target.value)}
                  placeholder="Write a comment... Use @ to notify teammates"
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowMentionList((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    <AtSign className="h-3.5 w-3.5" />
                    Mention teammate
                  </button>

                  <button
                    type="submit"
                    disabled={postingComment || !commentText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {postingComment ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Comment
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Right Sidebar: Assignees, Priority, Due Date, Labels, Delete */}
          <div className="space-y-5 border-t border-slate-200 pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <UserPlus className="h-3.5 w-3.5" />
                Assignees
              </h4>
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {(project.members || []).map((member) => {
                  const mUser = member.user;
                  const isAssigned = (task.assignees || []).some(
                    (a) => (a._id || a) === mUser._id
                  );

                  return (
                    <button
                      key={mUser._id}
                      type="button"
                      onClick={() => handleToggleAssignee(mUser._id)}
                      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-sm transition ${
                        isAssigned
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Avatar user={mUser} size="xs" />
                        <span className="truncate">{mUser.name}</span>
                      </span>
                      {isAssigned && (
                        <Check className="h-4 w-4 shrink-0 text-indigo-600" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Priority
              </label>
              <select
                value={task.priority || 'medium'}
                onChange={(e) => patchTask({ priority: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm capitalize text-slate-800 outline-none focus:border-indigo-500"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p} className="capitalize">
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                Due Date
              </label>
              <input
                type="date"
                value={
                  task.dueDate
                    ? new Date(task.dueDate).toISOString().slice(0, 10)
                    : ''
                }
                onChange={(e) =>
                  patchTask({ dueDate: e.target.value || null })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Tag className="h-3.5 w-3.5" />
                Labels
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(task.labels || []).map((label) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                  >
                    {label}
                    <button
                      type="button"
                      onClick={() => handleRemoveLabel(label)}
                      className="hover:text-indigo-950"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddLabel} className="flex gap-1.5">
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="Add label..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  Add
                </button>
              </form>
            </div>

            <div className="border-t border-slate-200 pt-4">
              {confirmDelete ? (
                <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <p className="text-xs font-medium text-rose-800">
                    Delete this task permanently?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteTask}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Task
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
