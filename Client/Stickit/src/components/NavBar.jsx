import { CheckSquare, FolderKanban, Kanban, LogOut } from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import Avatar from './Avatar';
import NotificationBell from './NotificationBell';

export default function NavBar() {
  const { user, logout } = useAuth();
  const { connected } = useSocket();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const navClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
      isActive
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-4 sm:gap-6">
          <Link
            to="/"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <Kanban className="h-4 w-4" />
            </span>
            Stickit
          </Link>

          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>
              <FolderKanban className="h-4 w-4" />
              <span className="hidden sm:inline">Projects</span>
            </NavLink>
            <NavLink to="/my-tasks" className={navClass}>
              <CheckSquare className="h-4 w-4" />
              <span className="hidden sm:inline">My Tasks</span>
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span
            title={connected ? 'Real-time updates active' : 'Connecting...'}
            className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${
              connected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {connected ? 'Live' : 'Syncing'}
          </span>

          <NotificationBell />

          <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
            <Link
              to="/profile"
              title="Profile & Security"
              className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-100"
            >
              <Avatar user={user} size="sm" />
              <span className="hidden text-sm font-medium text-slate-700 md:inline">
                {user?.name}
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-rose-600"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
