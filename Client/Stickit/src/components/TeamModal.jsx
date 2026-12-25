import { Check, Copy, Link2, Mail, Trash2, UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import api from '../api/Axios';
import Avatar from './Avatar';

export default function TeamModal({
  project,
  currentUserId,
  currentUserRole,
  onClose,
  onProjectUpdated,
  onRemovedSelf,
}) {
  const [memberSearch, setMemberSearch] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [teamError, setTeamError] = useState('');

  const [invites, setInvites] = useState([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [copiedId, setCopiedId] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);

  const canManageTeam = ['owner', 'admin'].includes(currentUserRole);
  const existingMemberIds = new Set(
    (project.members || []).map((m) => m.user._id)
  );

  useEffect(() => {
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
  }, [memberSearch]);

  useEffect(() => {
    if (!canManageTeam) return undefined;
    let active = true;
    api
      .get(`/projects/${project._id}/invites`)
      .then(({ data }) => {
        if (active) setInvites(data.invites || []);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [project._id, canManageTeam]);

  async function handleInviteMember(targetUserId) {
    setTeamError('');
    try {
      const { data } = await api.post(`/projects/${project._id}/members`, {
        userId: targetUserId,
        role: 'member',
      });
      onProjectUpdated(data.project);
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to add member');
    }
  }

  async function handleCreateInvite(withEmail) {
    setTeamError('');
    setCreatingInvite(true);
    try {
      const payload = { role: inviteRole };
      if (withEmail && inviteEmail.trim()) {
        payload.email = inviteEmail.trim();
      }
      const { data } = await api.post(`/projects/${project._id}/invites`, payload);
      setInvites((prev) => [data.invite, ...prev]);
      if (withEmail) setInviteEmail('');
      if (navigator.clipboard && data.inviteUrl) {
        navigator.clipboard.writeText(data.inviteUrl).catch(() => {});
        setCopiedId(data.invite._id);
        setTimeout(() => setCopiedId(''), 2000);
      }
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to create invite');
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleRevokeInvite(inviteId) {
    setTeamError('');
    try {
      await api.delete(`/projects/${project._id}/invites/${inviteId}`);
      setInvites((prev) => prev.filter((inv) => inv._id !== inviteId));
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to revoke invite');
    }
  }

  function copyLink(invite) {
    if (!invite.inviteUrl || !navigator.clipboard) return;
    navigator.clipboard.writeText(invite.inviteUrl).catch(() => {});
    setCopiedId(invite._id);
    setTimeout(() => setCopiedId(''), 2000);
  }

  async function handleRoleChange(memberId, role) {
    setTeamError('');
    try {
      const { data } = await api.patch(
        `/projects/${project._id}/members/${memberId}`,
        { role }
      );
      onProjectUpdated(data.project);
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to update role');
    }
  }

  async function handleRemoveMember(memberId) {
    setTeamError('');
    try {
      const { data } = await api.delete(
        `/projects/${project._id}/members/${memberId}`
      );
      if (memberId === currentUserId) {
        onRemovedSelf();
      } else {
        onProjectUpdated(data.project);
      }
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Failed to remove member');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Project Team ({project.members?.length || 1})
          </h2>
          <button
            type="button"
            onClick={onClose}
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
          <div className="mb-5 space-y-4">
            {/* Search existing users */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Add Registered User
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

              {userResults.filter((u) => !existingMemberIds.has(u._id)).length >
                0 && (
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
                          + Add
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Shareable Link & Email Invites */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Email Invite & Shareable Link
                </span>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                >
                  <option value="member">Role: Member</option>
                  <option value="admin">Role: Admin</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <div className="relative min-w-48 flex-1">
                  <Mail className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={creatingInvite || !inviteEmail.trim()}
                  onClick={() => handleCreateInvite(true)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Invite Email
                </button>
                <button
                  type="button"
                  disabled={creatingInvite}
                  onClick={() => handleCreateInvite(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  New Link
                </button>
              </div>

              {invites.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {invites.map((inv) => (
                    <div
                      key={inv._id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-800">
                          {inv.email ? `Email: ${inv.email}` : 'Shareable invite link'}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {inv.role} • {inv.inviteUrl}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyLink(inv)}
                        className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                      >
                        {copiedId === inv._id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevokeInvite(inv._id)}
                        title="Revoke invite"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="max-h-60 space-y-2 overflow-y-auto">
          {(project.members || []).map((m) => {
            const isSelf = m.user._id === currentUserId;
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
                      onChange={(e) => handleRoleChange(m.user._id, e.target.value)}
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
  );
}
