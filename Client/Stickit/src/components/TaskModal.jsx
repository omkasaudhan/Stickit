import {
  Activity as ActivityIcon,
  Archive,
  AtSign,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Circle,
  Copy,
  Diamond,
  Download,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Send,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/Axios';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { formatFileSize, resolveAssetUrl } from '../utils/assets';
import { formatShortDate } from '../utils/dates';
import { LABEL_COLOR_SWATCHES, getLabelBadgeStyle } from '../utils/labels';
import Avatar from './Avatar';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export default function TaskModal({
  task,
  allTasks = [],
  project,
  currentUserRole,
  onClose,
  onTaskUpdated,
  onTaskCreated,
  onTaskArchived,
  onTaskDeleted,
  onProjectUpdated,
  onSelectTaskId,
  onCommentCountChange,
}) {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [editedTitle, setEditedTitle] = useState(null);
  const [editedDescription, setEditedDescription] = useState(null);
  const title = editedTitle ?? task.title;
  const description = editedDescription ?? (task.description || '');
  const [labelInput, setLabelInput] = useState('');
  const [labelColor, setLabelColor] = useState(LABEL_COLOR_SWATCHES[0]);
  const [savingDetails, setSavingDetails] = useState(false);

  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskAssignee, setSubtaskAssignee] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);

  const [blockerToAdd, setBlockerToAdd] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef(null);

  const [activeTab, setActiveTab] = useState('discussion');
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [activities, setActivities] = useState([]);
  const [loadingActivities, setLoadingActivities] = useState(false);

  const [commentText, setCommentText] = useState('');
  const [mentionedIds, setMentionedIds] = useState([]);
  const [showMentionList, setShowMentionList] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [typingUsers, setTypingUsers] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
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

  function handleSwitchTab(nextTab) {
    setActiveTab(nextTab);
    if (nextTab === 'activity') {
      setLoadingActivities(true);
      api
        .get(`/tasks/${task._id}/activities`)
        .then(({ data }) => {
          setActivities(data.activities || []);
        })
        .catch(() => {})
        .finally(() => {
          setLoadingActivities(false);
        });
    }
  }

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

    function handleActivityCreated({ activity }) {
      const actTaskId = activity?.task?._id || activity?.task;
      if (actTaskId !== task._id) return;
      setActivities((prev) =>
        prev.some((a) => a._id === activity._id) ? prev : [activity, ...prev]
      );
    }

    socket.on('comment:created', handleCommentCreated);
    socket.on('comment:updated', handleCommentUpdated);
    socket.on('comment:deleted', handleCommentDeleted);
    socket.on('task:typing', handleTyping);
    socket.on('activity:created', handleActivityCreated);

    return () => {
      socket.off('comment:created', handleCommentCreated);
      socket.off('comment:updated', handleCommentUpdated);
      socket.off('comment:deleted', handleCommentDeleted);
      socket.off('task:typing', handleTyping);
      socket.off('activity:created', handleActivityCreated);
    };
  }, [socket, task._id, user?._id]);

  const blockerIds = useMemo(
    () => new Set((task.blockedBy || []).map((b) => b._id || b)),
    [task.blockedBy]
  );

  const availableBlockers = useMemo(
    () =>
      allTasks.filter((t) => t._id !== task._id && !blockerIds.has(t._id)),
    [allTasks, task._id, blockerIds]
  );

  const blockingTasks = useMemo(
    () =>
      allTasks.filter((t) =>
        (t.blockedBy || []).some((b) => (b._id || b) === task._id)
      ),
    [allTasks, task._id]
  );

  async function patchTask(updates) {
    setError('');
    setSavingDetails(true);
    try {
      const { data } = await api.patch(`/tasks/${task._id}`, updates);
      onTaskUpdated(data.task);
      return data.task;
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update task');
      return null;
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
    setLabelInput('');

    const existingPalette = project.labelPalette || [];
    const normalized = cleaned.toLowerCase();
    const nextPalette = [
      ...existingPalette.filter(
        (item) => item.name?.trim().toLowerCase() !== normalized
      ),
      { name: cleaned, color: labelColor },
    ];

    if (!currentLabels.includes(cleaned)) {
      await patchTask({ labels: [...currentLabels, cleaned] });
    }

    try {
      const { data } = await api.patch(`/projects/${project._id}`, {
        labelPalette: nextPalette,
      });
      onProjectUpdated?.(data.project);
    } catch {
      // Palette update is non-blocking
    }
  }

  function handleRemoveLabel(labelToRemove) {
    patchTask({
      labels: (task.labels || []).filter((l) => l !== labelToRemove),
    });
  }

  async function handleAddSubtask(e) {
    e.preventDefault();
    const trimmed = subtaskTitle.trim();
    if (!trimmed) return;
    setAddingSubtask(true);
    setError('');
    try {
      const { data } = await api.post(`/tasks/${task._id}/subtasks`, {
        title: trimmed,
        assignee: subtaskAssignee || null,
      });
      onTaskUpdated(data.task);
      setSubtaskTitle('');
      setSubtaskAssignee('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add subtask');
    } finally {
      setAddingSubtask(false);
    }
  }

  async function handleToggleSubtask(subtask) {
    try {
      const { data } = await api.patch(
        `/tasks/${task._id}/subtasks/${subtask._id}`,
        { completed: !subtask.completed }
      );
      onTaskUpdated(data.task);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update subtask');
    }
  }

  async function handleDeleteSubtask(subtaskId) {
    try {
      const { data } = await api.delete(
        `/tasks/${task._id}/subtasks/${subtaskId}`
      );
      onTaskUpdated(data.task);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove subtask');
    }
  }

  async function handleAddBlocker() {
    if (!blockerToAdd) return;
    const current = (task.blockedBy || []).map((b) => b._id || b);
    const updated = await patchTask({ blockedBy: [...current, blockerToAdd] });
    if (updated) setBlockerToAdd('');
  }

  async function handleRemoveBlocker(blockerId) {
    const current = (task.blockedBy || []).map((b) => b._id || b);
    await patchTask({
      blockedBy: current.filter((id) => id !== blockerId),
    });
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (file.type.startsWith('image/') && !task.coverImage) {
        formData.append('setAsCover', 'true');
      }
      const { data } = await api.post(`/tasks/${task._id}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onTaskUpdated(data.task);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to upload attachment');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDeleteAttachment(attachmentId) {
    try {
      const { data } = await api.delete(
        `/tasks/${task._id}/attachments/${attachmentId}`
      );
      onTaskUpdated(data.task);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete attachment');
    }
  }

  async function handleDuplicateTask() {
    setDuplicating(true);
    setError('');
    try {
      const { data } = await api.post(`/tasks/${task._id}/duplicate`, {});
      onTaskCreated?.(data.task);
      onSelectTaskId?.(data.task._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to duplicate task');
    } finally {
      setDuplicating(false);
    }
  }

  async function handleArchiveTask() {
    const updated = await patchTask({ archived: true });
    if (updated) {
      onTaskArchived?.(task._id);
      onClose();
    }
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
  const subtasks = task.subtasks || [];
  const completedSubtasks = subtasks.filter((s) => s.completed).length;
  const coverSrc = resolveAssetUrl(task.coverImage);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        {coverSrc && (
          <div className="relative h-36 w-full shrink-0 bg-slate-100">
            <img
              src={coverSrc}
              alt="Task cover"
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => patchTask({ coverImage: '' })}
              className="absolute right-3 bottom-3 rounded-lg bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs hover:bg-slate-900"
            >
              Remove Cover
            </button>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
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

            <button
              type="button"
              onClick={() => patchTask({ completed: !task.completed })}
              className={`ml-2 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                task.completed
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700'
              }`}
            >
              {task.completed ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Circle className="h-3.5 w-3.5" />
              )}
              {task.completed ? 'Completed' : 'Mark Complete'}
            </button>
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
          {/* Left 2 columns: Title, description, subtasks, attachments, tabs */}
          <div className="space-y-6 md:col-span-2">
            <form onSubmit={handleSaveTextFields} className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setEditedTitle(e.target.value)}
                className={`w-full rounded-lg border border-transparent px-2 py-1 text-xl font-bold outline-none transition hover:border-slate-200 focus:border-indigo-500 focus:bg-slate-50/60 ${
                  task.completed ? 'text-slate-500 line-through' : 'text-slate-900'
                }`}
              />

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Description
                </label>
                <textarea
                  rows={3}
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

            {/* Subtasks / Checklist Section */}
            <div className="border-t border-slate-200 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <CheckSquare className="h-4 w-4 text-indigo-600" />
                  Checklist & Subtasks ({completedSubtasks}/{subtasks.length})
                </h3>
              </div>

              {subtasks.length > 0 && (
                <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{
                      width: `${Math.round(
                        (completedSubtasks / subtasks.length) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}

              <div className="mb-3 space-y-2">
                {subtasks.map((st) => (
                  <div
                    key={st._id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSubtask(st)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      {st.completed ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span
                        className={`truncate text-sm ${
                          st.completed
                            ? 'text-slate-400 line-through'
                            : 'text-slate-800'
                        }`}
                      >
                        {st.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      {st.assignee && <Avatar user={st.assignee} size="xs" />}
                      <button
                        type="button"
                        onClick={() => handleDeleteSubtask(st._id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddSubtask} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  placeholder="Add checklist item..."
                  className="min-w-44 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <select
                  value={subtaskAssignee}
                  onChange={(e) => setSubtaskAssignee(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-500"
                >
                  <option value="">Unassigned</option>
                  {(project.members || []).map((m) => (
                    <option key={m.user._id} value={m.user._id}>
                      {m.user.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={addingSubtask || !subtaskTitle.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>
            </div>

            {/* Attachments Section */}
            <div className="border-t border-slate-200 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Paperclip className="h-4 w-4 text-indigo-600" />
                  Attachments ({task.attachments?.length || 0})
                </h3>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {uploadingFile ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Attach File
                  </button>
                </div>
              </div>

              {(task.attachments?.length || 0) > 0 && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {task.attachments.map((att) => {
                    const isImage = att.mimeType?.startsWith('image/');
                    const assetUrl = resolveAssetUrl(att.url);
                    const isCover = task.coverImage === att.url;

                    return (
                      <div
                        key={att._id}
                        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                      >
                        {isImage ? (
                          <img
                            src={assetUrl}
                            alt={att.originalName}
                            className="h-12 w-12 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                            <Paperclip className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <a
                            href={assetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-xs font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {att.originalName}
                          </a>
                          <p className="text-[11px] text-slate-400">
                            {formatFileSize(att.size)}
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            {isImage && (
                              <button
                                type="button"
                                onClick={() =>
                                  patchTask({
                                    coverImage: isCover ? '' : att.url,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                              >
                                <ImageIcon className="h-3 w-3" />
                                {isCover ? 'Unset Cover' : 'Set Cover'}
                              </button>
                            )}
                            <a
                              href={assetUrl}
                              download={att.originalName}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-700"
                            >
                              <Download className="h-3 w-3" />
                              Download
                            </a>
                            <button
                              type="button"
                              onClick={() => handleDeleteAttachment(att._id)}
                              className="text-[11px] font-medium text-rose-600 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Discussion / Activity Tabs */}
            <div className="border-t border-slate-200 pt-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('discussion')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      activeTab === 'discussion'
                        ? 'bg-white text-indigo-600 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Discussion ({comments.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('activity')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      activeTab === 'activity'
                        ? 'bg-white text-indigo-600 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ActivityIcon className="h-3.5 w-3.5" />
                    Activity
                  </button>
                </div>

                {activeTab === 'discussion' && typingUsers.length > 0 && (
                  <span className="text-xs italic text-indigo-600">
                    {typingUsers.map((u) => u.name).join(', ')}{' '}
                    {typingUsers.length === 1 ? 'is' : 'are'} typing...
                  </span>
                )}
              </div>

              {activeTab === 'activity' ? (
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {loadingActivities ? (
                    <div className="flex justify-center py-6">
                      <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                    </div>
                  ) : activities.length === 0 ? (
                    <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                      No activity recorded for this task yet.
                    </p>
                  ) : (
                    activities.map((item) => (
                      <div
                        key={item._id}
                        className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                      >
                        <Avatar user={item.actor} size="xs" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-slate-800">{item.summary}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {new Date(item.createdAt).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>

          {/* Right Sidebar */}
          <div className="space-y-5 border-t border-slate-200 pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <UserPlus className="h-3.5 w-3.5" />
                Assignees
              </h4>
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Priority
                </label>
                <select
                  value={task.priority || 'medium'}
                  onChange={(e) => patchTask({ priority: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium capitalize text-slate-800 outline-none focus:border-indigo-500"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p} className="capitalize">
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Calendar className="h-3 w-3" />
                  Due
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Milestone toggle */}
            <div>
              <button
                type="button"
                onClick={() => patchTask({ isMilestone: !task.isMilestone })}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  task.isMilestone
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Diamond className="h-3.5 w-3.5" />
                  Milestone Task
                </span>
                <span>{task.isMilestone ? 'On' : 'Off'}</span>
              </button>
            </div>

            {/* Colored Labels */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Tag className="h-3.5 w-3.5" />
                Labels
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(task.labels || []).map((label) => (
                  <span
                    key={label}
                    style={getLabelBadgeStyle(label, project.labelPalette)}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium"
                  >
                    {label}
                    <button
                      type="button"
                      onClick={() => handleRemoveLabel(label)}
                      className="hover:opacity-75"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddLabel} className="space-y-2">
                <div className="flex gap-1.5">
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
                </div>
                <div className="flex items-center gap-1.5">
                  {LABEL_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setLabelColor(swatch)}
                      style={{ backgroundColor: swatch }}
                      className={`h-4 w-4 rounded-full transition ${
                        labelColor === swatch
                          ? 'scale-115 ring-2 ring-slate-900 ring-offset-1'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </form>
            </div>

            {/* Dependencies */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                Blocked By ({task.blockedBy?.length || 0})
              </label>

              {(task.blockedBy || []).length > 0 && (
                <div className="mb-2 space-y-1">
                  {task.blockedBy.map((blocker) => (
                    <div
                      key={blocker._id}
                      className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTaskId?.(blocker._id)}
                        className={`min-w-0 flex-1 truncate text-left font-medium hover:text-indigo-600 ${
                          blocker.completed
                            ? 'text-slate-400 line-through'
                            : 'text-slate-800'
                        }`}
                      >
                        {blocker.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBlocker(blocker._id)}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {availableBlockers.length > 0 && (
                <div className="flex gap-1.5">
                  <select
                    value={blockerToAdd}
                    onChange={(e) => setBlockerToAdd(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-500"
                  >
                    <option value="">Select blocker task...</option>
                    {availableBlockers.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!blockerToAdd}
                    onClick={handleAddBlocker}
                    className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                  >
                    Link
                  </button>
                </div>
              )}

              {blockingTasks.length > 0 && (
                <div className="mt-2.5">
                  <p className="mb-1 text-[11px] font-semibold text-slate-400">
                    Blocking:
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {blockingTasks.map((bt) => (
                      <button
                        key={bt._id}
                        type="button"
                        onClick={() => onSelectTaskId?.(bt._id)}
                        className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                      >
                        {bt.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Actions: Duplicate, Archive, Delete */}
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={duplicating}
                onClick={handleDuplicateTask}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <Copy className="h-3.5 w-3.5" />
                {duplicating ? 'Duplicating...' : 'Duplicate Task'}
              </button>

              <button
                type="button"
                onClick={handleArchiveTask}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Archive className="h-3.5 w-3.5" />
                Archive Task
              </button>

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

              {task.dueDate && (
                <p className="pt-1 text-center text-[11px] text-slate-400">
                  Due {formatShortDate(task.dueDate)}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
