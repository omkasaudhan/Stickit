import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import api from '../api/Axios';
import { useAuth } from './AuthContext';
import { SocketContext } from './SocketContext';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

export function SocketProvider({ children }) {
  const { user, token } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((notification) => {
    setToast(notification);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Non-blocking error
    }
  }, [token]);

  useEffect(() => {
    if (!user || !token) {
      return undefined;
    }

    let active = true;
    api
      .get('/notifications')
      .then(({ data }) => {
        if (active) {
          setNotifications(data.notifications || []);
          setUnreadCount(data.unreadCount || 0);
        }
      })
      .catch(() => {});

    const instance = io(SOCKET_URL, {
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    instance.on('connect', () => {
      setSocket(instance);
      setConnected(true);
    });
    instance.on('disconnect', () => setConnected(false));

    instance.on('notification:new', (notification) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === notification._id)) return prev;
        return [notification, ...prev].slice(0, 30);
      });
      setUnreadCount((prev) => prev + 1);
      showToast(notification);
    });

    return () => {
      active = false;
      instance.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [user, token, showToast]);

  const markAsRead = useCallback(async (notificationId) => {
    try {
      const { data } = await api.patch(`/notifications/${notificationId}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, isRead: true } : n))
      );
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // Ignore transient failures
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      await api.patch('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore transient failures
    }
  }, []);

  const isActiveSession = Boolean(user && token);

  return (
    <SocketContext.Provider
      value={{
        socket: isActiveSession ? socket : null,
        connected: isActiveSession ? connected : false,
        notifications: isActiveSession ? notifications : [],
        unreadCount: isActiveSession ? unreadCount : 0,
        markAsRead,
        markAllAsRead,
        refreshNotifications,
      }}
    >
      {children}
      {isActiveSession && toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-indigo-200 bg-white p-4 shadow-lg ring-1 ring-black/5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                New Notification
              </p>
              <p className="mt-1 text-sm text-slate-800">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs font-medium text-slate-400 hover:text-slate-600"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </SocketContext.Provider>
  );
}
