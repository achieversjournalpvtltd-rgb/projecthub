import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, Trash2, ExternalLink, AlertTriangle, Calendar, Users } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';
import SortableHeader from '../components/SortableHeader';
import {
  formatDate,
  formatCurrency,
  getPriorityBadgeClass,
  getStatusBadgeClass,
  getQuotationBadgeClass,
} from '../utils/formatters';

function compareValues(a, b, direction = 'asc') {
  const dir = direction === 'asc' ? 1 : -1;
  if (a === b) return 0;
  if (a === null || a === undefined) return 1 * dir;
  if (b === null || b === undefined) return -1 * dir;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * dir;
}

export default function ProjectsPage() {
  const { hasRole } = useAuth();
  const [searchParams] = useSearchParams();

  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('table');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [delayedOnly, setDelayedOnly] = useState(searchParams.get('delayed') === 'true');
  const [sortConfig, setSortConfig] = useState({ key: 'name', direction: 'asc' });
  const [error, setError] = useState('');

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (typeFilter) params.projectType = typeFilter;
      if (statusFilter) params.status = statusFilter;
      if (priorityFilter) params.priority = priorityFilter;
      if (delayedOnly) params.delayed = 'true';

      const { data } = await api.get('/projects', { params });
      setProjects(data.projects || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch projects.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter, priorityFilter, delayedOnly]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortedProjects = useMemo(() => {
    return [...projects].sort((a, b) => {
      switch (sortConfig.key) {
        case 'projectId':
          return compareValues(a.projectId, b.projectId, sortConfig.direction);
        case 'name':
          return compareValues(a.name, b.name, sortConfig.direction);
        case 'projectType':
          return compareValues(a.projectType || 'Project', b.projectType || 'Project', sortConfig.direction);
        case 'category':
          return compareValues(a.category, b.category, sortConfig.direction);
        case 'priority':
          return compareValues(a.priority, b.priority, sortConfig.direction);
        case 'status':
          return compareValues(a.status, b.status, sortConfig.direction);
        case 'quotation':
          return compareValues(a.quotation?.amount || 0, b.quotation?.amount || 0, sortConfig.direction);
        case 'progress':
          return compareValues(a.progress || 0, b.progress || 0, sortConfig.direction);
        case 'expectedEndDate':
          return compareValues(
            a.expectedEndDate ? new Date(a.expectedEndDate).getTime() : 0,
            b.expectedEndDate ? new Date(b.expectedEndDate).getTime() : 0,
            sortConfig.direction
          );
        case 'team':
          return compareValues(a.teamMembers?.length || 0, b.teamMembers?.length || 0, sortConfig.direction);
        default:
          return 0;
      }
    });
  }, [projects, sortConfig]);

  const handleDelete = async (project) => {
    if (!window.confirm(`Delete project "${project.name}" and all its tasks/files?`)) return;
    try {
      await api.delete(`/projects/${project._id}`);
      await fetchProjects();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete project.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage project lifecycles, quotations, embedded source uploads, and deadlines.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1 rounded text-xs font-medium ${
                viewMode === 'table' ? 'bg-slate-900 text-white dark:bg-indigo-600' : 'text-slate-500'
              }`}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1 rounded text-xs font-medium ${
                viewMode === 'cards' ? 'bg-slate-900 text-white dark:bg-indigo-600' : 'text-slate-500'
              }`}
            >
              Cards
            </button>
          </div>

          {hasRole('Admin') && (
            <Link to="/projects/new" className="btn-primary">
              <Plus className="w-4 h-4" />
              Create Project
            </Link>
          )}
        </div>
      </div>

      {/* Type Tabs: All | Projects | Workshops / Educational Programs */}
      <div className="flex flex-wrap gap-2">
        {[
          { label: 'All Items', value: '' },
          { label: 'Projects', value: 'Project' },
          { label: 'Workshops & Educational Programs', value: 'Workshop / Educational Program' },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            onClick={() => setTypeFilter(tab.value)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              typeFilter === tab.value
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project name, ID, category..."
            className="input-field pl-9"
          />
        </div>

        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field">
          <option value="">All Statuses</option>
          <option value="Not Started">Not Started</option>
          <option value="Planning">Planning</option>
          <option value="In Progress">In Progress</option>
          <option value="On Hold">On Hold</option>
          <option value="Completed">Completed</option>
        </select>

        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="input-field">
          <option value="">All Priorities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
          <option value="Critical">Critical</option>
        </select>

        <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={delayedOnly}
            onChange={(e) => setDelayedOnly(e.target.checked)}
            className="rounded text-rose-500"
          />
          <span>Delayed Only</span>
        </label>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-600 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading projects..." />
      ) : sortedProjects.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          No projects match your filters.
        </div>
      ) : viewMode === 'table' ? (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <SortableHeader label="ID" sortKey="projectId" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Name" sortKey="name" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Type" sortKey="projectType" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Category" sortKey="category" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Priority" sortKey="priority" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Quotation" sortKey="quotation" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Progress" sortKey="progress" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Team" sortKey="team" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Expected End" sortKey="expectedEndDate" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-right uppercase tracking-wider text-[11px] font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedProjects.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono text-slate-500">{p.projectId}</td>
                  <td className="px-4 py-3">
                    <Link to={`/projects/${p._id}`} className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400">
                      {p.name}
                    </Link>
                    {p.isDelayed && (
                      <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/10 text-rose-600">
                        <AlertTriangle className="w-3 h-3" /> {p.delayedDays}d
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {p.projectType === 'Workshop / Educational Program' ? 'Workshop / Edu' : 'Project'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{p.category}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getPriorityBadgeClass(p.priority)}`}>
                      {p.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getStatusBadgeClass(p.status)}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{formatCurrency(p.quotation?.amount, p.quotation?.currency)}</div>
                    <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] border ${getQuotationBadgeClass(p.quotation?.status)}`}>
                      {p.quotation?.status || 'Draft'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold">{p.progress || 0}%</td>
                  <td className="px-4 py-3">{p.teamMembers?.length || 0}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(p.expectedEndDate)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link to={`/projects/${p._id}`} className="btn-secondary py-1 px-2.5 text-xs">
                        Open
                      </Link>
                      {hasRole('Admin') && (
                        <button
                          type="button"
                          onClick={() => handleDelete(p)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {sortedProjects.map((p) => (
            <div key={p._id} className="card-surface p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono text-slate-500">{p.projectId}</span>
                    <Link to={`/projects/${p._id}`} className="block text-base font-bold hover:text-indigo-600 mt-0.5">
                      {p.name}
                    </Link>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getStatusBadgeClass(p.status)}`}>
                    {p.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{p.description}</p>
                <div className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500">Quotation</span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{formatCurrency(p.quotation?.amount, p.quotation?.currency)}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] border ${getQuotationBadgeClass(p.quotation?.status)}`}>
                      {p.quotation?.status || 'Draft'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-500">Lifecycle Progress</span>
                    <span className="font-semibold">{p.progress || 0}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-slate-900 dark:bg-indigo-500" style={{ width: `${p.progress || 0}%` }} />
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" />{p.teamMembers?.length || 0} members</span>
                  <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />Due {formatDate(p.expectedEndDate)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Link to={`/projects/${p._id}`} className="btn-secondary flex-1 py-1.5 text-xs">
                    <ExternalLink className="w-3.5 h-3.5" />
                    Details, Uploads & Quotation
                  </Link>
                  {hasRole('Admin') && (
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-rose-500 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
