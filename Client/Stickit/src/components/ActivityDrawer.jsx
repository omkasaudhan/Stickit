import { Activity as ActivityIcon, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import api from '../api/Axios';
import { useSocket } from '../context/SocketContext';
import Avatar from './Avatar';

export default function ActivityDrawer({ projectId, onClose, onSelectTaskId }) {
  const { socket } = useSocket();
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/projects/${projectId}/activities`)
      .then(({ data }) => {
        if (active) setActivities(data.activities || []);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Unable to load activity log');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNew = ({ activity }) => {
      if (!activity || activity.project !== projectId) return;
      setActivities((prev) =>
        prev.some((a) => a._id === activity._id) ? prev : [activity, ...prev]
      );
    };
    socket.on('activity:created', handleNew);
    return () => socket.off('activity:created', handleNew);
  }, [socket, projectId]);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ActivityIcon className="h-4 w-4 text-indigo-600" />
            Project Activity Log
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : activities.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No recorded activity yet.
            </p>
          ) : (
            activities.map((item) => (
              <div
                key={item._id}
                className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
              >
                <Avatar user={item.actor} size="xs" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-relaxed text-slate-800">
                    {item.summary}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                    <span>
                      {new Date(item.createdAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {item.task?._id && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTaskId(item.task._id);
                          onClose();
                        }}
                        className="font-semibold text-indigo-600 hover:underline"
                      >
                        View task
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
