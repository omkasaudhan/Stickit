import {
  CheckSquare,
  FolderKanban,
  Loader2,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/Axios';
import Avatar from '../components/Avatar';
import NavBar from '../components/NavBar';
import { useAuth } from '../context/AuthContext';

const PROJECT_COLORS = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
];

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(PROJECT_COLORS[0]);
  const [userQuery, setUserQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    let active = true;
    async function fetchProjects() {
      try {
        const { data } = await api.get('/projects');
        if (active) setProjects(data.projects || []);
      } catch (err) {
        if (active) {
          setError(err.response?.data?.message || 'Failed to load projects');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchProjects();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showCreate) return undefined;
    let active = true;

    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/auth/users/search', {
          params: { q: userQuery },
        });
        if (active) {
          setSearchResults(data.users || []);
        }
      } catch {
        // Ignore search failures
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [userQuery, showCreate]);

  function toggleMember(candidate) {
    setSelectedMembers((prev) =>
      prev.some((m) => m._id === candidate._id)
        ? prev.filter((m) => m._id !== candidate._id)
        : [...prev, candidate]
    );
  }

  async function handleCreateProject(e) {
    e.preventDefault();
    setCreateError('');
    setCreating(true);

    try {
      const { data } = await api.post('/projects', {
        title,
        description,
        color,
        memberIds: selectedMembers.map((m) => m._id),
      });
      setProjects((prev) => [data.project, ...prev]);
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setSelectedMembers([]);
      setUserQuery('');
      navigate(`/projects/${data.project._id}`);
    } catch (err) {
      setCreateError(
        err.response?.data?.message || 'Failed to create project'
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Your Group Projects
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Create shared boards, assign tasks, and collaborate in real time.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Group Project
          </button>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <FolderKanban className="mx-auto h-12 w-12 text-slate-400" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              No projects yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Kick off your first collaborative Stickit board and invite
              teammates to start tracking tasks.
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Create First Project
            </button>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => {
              const myMembership = project.members?.find(
                (m) => (m.user?._id || m.user) === user?._id
              );

              return (
                <Link
                  key={project._id}
                  to={`/projects/${project._id}`}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
                >
                  <div>
                    <div
                      className="h-2 w-full"
                      style={{ backgroundColor: project.color || '#4f46e5' }}
                    />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-lg font-semibold text-slate-900 group-hover:text-indigo-600">
                          {project.title}
                        </h3>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-600">
                          {myMembership?.role || 'member'}
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-2 text-sm text-slate-500">
                        {project.description || 'No description added yet.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-5 py-3">
                    <div className="flex -space-x-2">
                      {(project.members || []).slice(0, 5).map((member) => (
                        <Avatar
                          key={member.user?._id || member.user}
                          user={member.user}
                          size="xs"
                        />
                      ))}
                      {(project.members?.length || 0) > 5 && (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700 ring-2 ring-white">
                          +{project.members.length - 5}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {project.members?.length || 1}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CheckSquare className="h-3.5 w-3.5" />
                        {project.taskCount ?? 0}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Create Group Project
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Project Title
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Q1 Website Redesign"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Goals, deliverables, or team scope..."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Board Color
                </label>
                <div className="flex gap-2">
                  {PROJECT_COLORS.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      style={{ backgroundColor: swatch }}
                      className={`h-7 w-7 rounded-full transition ${
                        color === swatch
                          ? 'scale-110 ring-2 ring-slate-900 ring-offset-2'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Invite Teammates (optional)
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Search registered users by name or email..."
                    className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                {selectedMembers.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedMembers.map((m) => (
                      <span
                        key={m._id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
                      >
                        {m.name}
                        <button
                          type="button"
                          onClick={() => toggleMember(m)}
                          className="hover:text-indigo-900"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="mt-2 max-h-36 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {searchResults.map((candidate) => {
                      const isSelected = selectedMembers.some(
                        (m) => m._id === candidate._id
                      );
                      return (
                        <button
                          key={candidate._id}
                          type="button"
                          onClick={() => toggleMember(candidate)}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-slate-50 ${
                            isSelected ? 'bg-indigo-50/60' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <Avatar user={candidate} size="xs" />
                            <div>
                              <p className="font-medium text-slate-800">
                                {candidate.name}
                              </p>
                              <p className="text-xs text-slate-400">
                                {candidate.email}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-indigo-600">
                            {isSelected ? 'Added' : '+ Add'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
