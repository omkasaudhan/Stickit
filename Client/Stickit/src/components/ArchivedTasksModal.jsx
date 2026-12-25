import { Archive, Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import api from '../api/Axios';

export default function ArchivedTasksModal({
  project,
  onClose,
  onRestored,
  onDeleted,
}) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/projects/${project._id}/tasks/archived`)
      .then(({ data }) => {
        if (active) setTasks(data.tasks || []);
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.message || 'Unable to load archived tasks'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [project._id]);

  async function handleRestore(taskId) {
    setError('');
    try {
      const { data } = await api.patch(`/tasks/${taskId}`, { archived: false });
      setTasks((prev) => prev.filter((t) => t._id !== taskId));
      onRestored(data.task);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to restore task');
    }
  }

  async function handleDelete(taskId) {
    setError('');
    try {
      await api.delete(`/tasks/${taskId}`);
      setTasks((prev) => prev.filter((t) => t._id !== taskId));
      onDeleted(taskId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete task');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Archive className="h-4 w-4 text-indigo-600" />
            Archived Tasks ({tasks.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-2.5 overflow-y-auto p-6">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : tasks.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No archived cards on this board.
            </p>
          ) : (
            tasks.map((task) => {
              const colName =
                project.columns?.find((c) => c._id === task.columnId)?.title ||
                'Board';
              return (
                <div
                  key={task._id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Column: {colName}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRestore(task._id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(task._id)}
                      title="Delete permanently"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
