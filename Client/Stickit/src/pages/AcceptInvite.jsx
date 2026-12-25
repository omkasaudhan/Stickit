import { ArrowRight, Kanban, Loader2, ShieldAlert, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api/Axios';
import { useAuth } from '../context/AuthContext';

export default function AcceptInvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get(`/invites/${token}`)
      .then(({ data }) => {
        if (active) setInvite(data.invite);
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.message ||
              'Invite link is invalid, expired, or revoked.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function handleAccept() {
    setError('');
    setAccepting(true);
    try {
      const { data } = await api.post(`/invites/${token}/accept`);
      navigate(`/projects/${data.project._id}`, { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to accept invite');
    } finally {
      setAccepting(false);
    }
  }

  const redirectTarget = `/invite/${token}`;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-100 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md">
            <Kanban className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Project Board Invitation
          </h1>
        </div>

        {loading || authLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          </div>
        ) : error && !invite ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <p className="text-sm text-rose-700">{error}</p>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Go to Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: invite.project?.color || '#4f46e5' }}
                />
                <h2 className="text-base font-bold text-slate-900">
                  {invite.project?.title}
                </h2>
              </div>
              {invite.project?.description && (
                <p className="mt-1.5 text-sm text-slate-600">
                  {invite.project.description}
                </p>
              )}
              <p className="mt-3 text-xs text-slate-500">
                Invited by <span className="font-semibold">{invite.invitedBy?.name}</span>{' '}
                as <span className="font-semibold capitalize">{invite.role}</span>
              </p>
              {invite.email && (
                <p className="mt-1 text-xs text-indigo-600">
                  Reserved for {invite.email}
                </p>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            )}

            {user ? (
              <div className="space-y-3">
                <p className="text-center text-xs text-slate-500">
                  Signed in as <span className="font-semibold">{user.email}</span>
                </p>
                <button
                  type="button"
                  onClick={handleAccept}
                  disabled={accepting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {accepting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserCheck className="h-4 w-4" />
                  )}
                  Accept & Join Project
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <Link
                  to={`/register?redirect=${encodeURIComponent(redirectTarget)}`}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Create Account to Join
                </Link>
                <Link
                  to={`/login?redirect=${encodeURIComponent(redirectTarget)}`}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Sign In to Existing Account
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
