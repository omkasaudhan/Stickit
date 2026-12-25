import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Diamond,
  ListChecks,
  Loader2,
  Lock,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import api from '../api/Axios';
import Avatar from './Avatar';

const PRIORITY_COLORS = {
  urgent: 'bg-rose-500',
  high: 'bg-amber-500',
  medium: 'bg-sky-500',
  low: 'bg-slate-400',
};

export default function BoardAnalyticsView({ projectId, tasks, columns }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/projects/${projectId}/analytics`)
      .then(({ data }) => {
        if (active) setAnalytics(data.analytics);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Unable to load analytics');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, tasks, columns]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error || 'No analytics available'}
      </div>
    );
  }

  const maxColumnTotal = Math.max(
    1,
    ...(analytics.byColumn || []).map((c) => c.total)
  );
  const totalTasks = Math.max(1, analytics.totalTasks);

  return (
    <div className="space-y-6 pb-8">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Completion Rate</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics.completionRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.completedTasks} of {analytics.totalTasks} active tasks done
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Overdue & Due Soon</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              analytics.overdueTasks > 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {analytics.overdueTasks} overdue
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            {analytics.dueSoonTasks} due in next 48h
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Milestones & Blocked</span>
            <Diamond className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics.milestoneTasks} milestones
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-rose-600">
            <Lock className="h-3.5 w-3.5" />
            {analytics.blockedTasks} blocked tasks
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Active vs Archived</span>
            <Archive className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics.activeTasks} open
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.archivedCount} archived cards
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Tasks by Column */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <ListChecks className="h-4 w-4 text-indigo-600" />
            Tasks by Column
          </h3>
          <div className="space-y-3">
            {(analytics.byColumn || []).map((col) => {
              const barPct = Math.round((col.total / maxColumnTotal) * 100);
              return (
                <div key={col.columnId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {col.title}
                    </span>
                    <span className="text-slate-500">
                      {col.total} ({col.completed} done)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Tasks by Priority */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-4 text-sm font-bold text-slate-900">
            Tasks by Priority
          </h3>
          <div className="space-y-3">
            {['urgent', 'high', 'medium', 'low'].map((priority) => {
              const count = analytics.byPriority?.[priority] || 0;
              const pct = Math.round((count / totalTasks) * 100);
              return (
                <div key={priority} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold capitalize text-slate-700">
                      {priority}
                    </span>
                    <span className="text-slate-500">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${PRIORITY_COLORS[priority]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Member Workload */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="mb-4 text-sm font-bold text-slate-900">
          Workload by Member
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <tr>
                <th className="py-2 pr-4">Member</th>
                <th className="px-3 py-2">Assigned</th>
                <th className="px-3 py-2">Completed</th>
                <th className="px-3 py-2">Overdue</th>
                <th className="py-2 pl-3">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(analytics.byMember || []).map((entry) => {
                const pct =
                  entry.assigned > 0
                    ? Math.round((entry.completed / entry.assigned) * 100)
                    : 0;
                return (
                  <tr key={entry.user._id}>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar user={entry.user} size="xs" />
                        <span className="font-medium text-slate-800">
                          {entry.user.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{entry.assigned}</td>
                    <td className="px-3 py-2.5 text-emerald-600">
                      {entry.completed}
                    </td>
                    <td className="px-3 py-2.5 text-rose-600">
                      {entry.overdue}
                    </td>
                    <td className="py-2.5 pl-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-slate-500">{pct}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
