import React, { useEffect, useState } from 'react';
import { Folder, ChevronDown, ChevronRight, Search, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDate } from '../utils/formatters';

export default function SuperAdminProjectsPage() {
  const [groups, setGroups] = useState([]);
  const [expanded, setExpanded] = useState({});
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGrouped = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/companies/grouped-projects', {
        params: { search, status, sortBy, sortDir },
      });
      setGroups(data.groups || []);
      // Auto-expand first group or groups with matches
      const init = {};
      (data.groups || []).forEach((g, idx) => {
        if (idx === 0 || search.trim()) init[g.companyId] = true;
      });
      setExpanded((prev) => ({ ...init, ...prev }));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load company projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGrouped();
  }, [status, sortBy, sortDir]);

  const toggle = (id) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Company-Wise Projects</h1>
        <p className="text-sm text-slate-500">All projects organized securely under their respective company folders.</p>
      </div>

      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadGrouped()}
            placeholder="Search project, ID, manager, employee..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="Not Started">Not Started</option>
          <option value="Planning">Planning</option>
          <option value="In Progress">In Progress</option>
          <option value="On Hold">On Hold</option>
          <option value="Completed">Completed</option>
        </select>
        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [k, d] = e.target.value.split(':');
            setSortBy(k);
            setSortDir(d);
          }}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="name:asc">Name (A → Z)</option>
          <option value="name:desc">Name (Z → A)</option>
          <option value="progress:desc">Progress (High → Low)</option>
          <option value="expectedEndDate:asc">Deadline (Soonest)</option>
        </select>
        <button
          type="button"
          onClick={loadGrouped}
          className="px-4 py-2 rounded-lg bg-[#163b76] text-white text-sm font-medium"
        >
          Apply
        </button>
      </div>

      {loading ? (
        <LoadingSpinner text="Loading company folders..." />
      ) : groups.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-slate-500 text-sm">
          No companies found.
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((g) => {
            const isOpen = Boolean(expanded[g.companyId]);
            return (
              <div
                key={g.companyId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggle(g.companyId)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: g.brandColor || '#163b76' }}
                    >
                      <Folder className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{g.companyName}</p>
                      <p className="text-xs text-slate-500">{g.industryType}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs shrink-0">
                    <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#163b76] font-semibold">
                      {g.projectCount} Projects
                    </span>
                    <span className="hidden sm:inline px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                      {g.completedCount} Completed
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
                    {g.projects.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">No projects under this company yet.</p>
                    ) : (
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                          <tr>
                            <th className="px-4 py-2.5 text-left font-semibold">Project</th>
                            <th className="px-4 py-2.5 text-left font-semibold">Manager</th>
                            <th className="px-4 py-2.5 text-left font-semibold">Employees</th>
                            <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                            <th className="px-4 py-2.5 text-left font-semibold">Progress</th>
                            <th className="px-4 py-2.5 text-left font-semibold">Deadline</th>
                            <th className="px-4 py-2.5 text-right font-semibold">Open</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {g.projects.map((p) => (
                            <tr key={p._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="px-4 py-2.5">
                                <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                                <div className="text-xs text-slate-500">{p.projectId}</div>
                              </td>
                              <td className="px-4 py-2.5 text-xs">{p.projectManager?.name || '—'}</td>
                              <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                                {(p.teamMembers || []).map((m) => m.name).join(', ') || '—'}
                              </td>
                              <td className="px-4 py-2.5 text-xs">
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
                                  {p.status}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-xs font-semibold">{p.progress || 0}%</td>
                              <td className="px-4 py-2.5 text-xs">{formatDate(p.expectedEndDate)}</td>
                              <td className="px-4 py-2.5 text-right">
                                <Link
                                  to={`/projects/${p._id}`}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#163b76] hover:underline"
                                >
                                  View <ArrowRight className="w-3 h-3" />
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
