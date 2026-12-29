import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  Activity,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  Plus,
  Calendar,
  ArrowRight,
  DollarSign,
  Mic,
  Receipt,
  Check,
} from 'lucide-react';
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

export default function DashboardPage() {
  const { hasRole } = useAuth();
  const [data, setData] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'expectedEndDate', direction: 'asc' });

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/reports/dashboard'),
      api.get('/expenses').catch(() => ({ data: { expenses: [] } })),
    ])
      .then(([dashRes, expRes]) => {
        if (active) {
          setData(dashRes.data);
          setExpenses(expRes.data.expenses || []);
        }
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load dashboard data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortedProjects = useMemo(() => {
    const list = [...(data?.recentProjects || [])];
    return list.sort((a, b) => {
      switch (sortConfig.key) {
        case 'name':
          return compareValues(a.name, b.name, sortConfig.direction);
        case 'category':
          return compareValues(a.category, b.category, sortConfig.direction);
        case 'status':
          return compareValues(a.status, b.status, sortConfig.direction);
        case 'progress':
          return compareValues(a.progress || 0, b.progress || 0, sortConfig.direction);
        case 'quotation':
          return compareValues(a.quotation?.amount || 0, b.quotation?.amount || 0, sortConfig.direction);
        case 'expectedEndDate':
          return compareValues(
            a.expectedEndDate ? new Date(a.expectedEndDate).getTime() : 0,
            b.expectedEndDate ? new Date(b.expectedEndDate).getTime() : 0,
            sortConfig.direction
          );
        case 'schedule':
          return compareValues(a.delayedDays || 0, b.delayedDays || 0, sortConfig.direction);
        default:
          return 0;
      }
    });
  }, [data?.recentProjects, sortConfig]);

  if (loading) return <LoadingSpinner label="Loading workspace overview..." />;
  if (error) {
    return <div className="card-surface p-6 text-rose-600 text-sm">{error}</div>;
  }

  const { summary, upcomingDeadlines, pendingTasks } = data;
  const totalQuotation = (data?.recentProjects || []).reduce(
    (sum, p) => sum + (Number(p.quotation?.amount) || 0),
    0
  );

  const summaryCards = [
    { label: 'Total Projects', value: summary.totalProjects, icon: FolderKanban },
    { label: 'Active Projects', value: summary.activeProjects, icon: Activity },
    { label: 'Completed Projects', value: summary.completedProjects, icon: CheckCircle2 },
    { label: 'Delayed Projects', value: summary.overdueProjects, icon: AlertTriangle, highlight: summary.overdueProjects > 0 },
    { label: 'Total Quotation', value: formatCurrency(totalQuotation), icon: DollarSign },
    { label: 'Team Members', value: summary.totalTeamMembers, icon: Users },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Overview of active projects, quotations, deadlines, and pending developer tasks.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {hasRole('Admin') && (
            <Link to="/projects/new" className="btn-primary">
              <Plus className="w-4 h-4" />
              New Project
            </Link>
          )}
          <Link to="/projects" className="btn-secondary">
            <FolderKanban className="w-4 h-4" />
            All Projects
          </Link>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="card-surface p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</span>
                <Icon
                  className={`w-4 h-4 ${
                    card.highlight ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
              </div>
              <p
                className={`text-2xl font-bold tracking-tight ${
                  card.highlight ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                }`}
              >
                {card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Sortable Projects Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Active & Recent Projects</h2>
          <Link
            to="/projects"
            className="text-xs font-medium text-slate-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
          >
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <SortableHeader label="Project" sortKey="name" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Category" sortKey="category" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Quotation" sortKey="quotation" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Progress" sortKey="progress" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Expected Date" sortKey="expectedEndDate" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Schedule" sortKey="schedule" sortConfig={sortConfig} onSort={handleSort} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedProjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    No projects found.
                  </td>
                </tr>
              ) : (
                sortedProjects.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/projects/${p._id}`}
                        className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        {p.name}
                      </Link>
                      <span className="block text-[11px] font-mono text-slate-500">{p.projectId}</span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">{p.category}</td>
                    <td className="px-4 py-3.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getStatusBadgeClass(p.status)}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(p.quotation?.amount, p.quotation?.currency)}
                      </div>
                      <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] border ${getQuotationBadgeClass(p.quotation?.status)}`}>
                        {p.quotation?.status || 'Draft'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-slate-900 dark:bg-indigo-500 rounded-full"
                            style={{ width: `${p.progress || 0}%` }}
                          />
                        </div>
                        <span className="font-medium">{p.progress || 0}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">
                      {formatDate(p.expectedEndDate)}
                    </td>
                    <td className="px-4 py-3.5">
                      {p.isDelayed ? (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          Delayed {p.delayedDays}d
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">On Track</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Tasks & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pending Tasks</h2>
            <Link to="/tasks" className="text-xs font-medium text-slate-600 dark:text-indigo-400 hover:underline">
              Manage tasks
            </Link>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {pendingTasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">All tasks completed.</p>
            ) : (
              pendingTasks.slice(0, 6).map((t) => (
                <div key={t._id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{t.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {t.projectId?.name} • {t.assignedTo?.name || 'Unassigned'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-medium border shrink-0 ${getStatusBadgeClass(t.status)}`}>
                    {t.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Upcoming Deadlines</h2>
            <Link to="/projects" className="text-xs font-medium text-slate-600 dark:text-indigo-400 hover:underline">
              View projects
            </Link>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No upcoming deadlines.</p>
            ) : (
              upcomingDeadlines.slice(0, 6).map((d) => (
                <div key={`${d.type}-${d._id}`} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Calendar className={`w-4 h-4 shrink-0 ${d.isOverdue ? 'text-rose-600' : 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{d.title}</p>
                      <p className="text-[11px] text-slate-500">{d.type} • {d.code}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-xs font-semibold ${d.isOverdue ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                      {formatDate(d.dueDate)}
                    </p>
                    <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] border ${getPriorityBadgeClass(d.priority)}`}>
                      {d.priority}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Role-Specific Integrated Expense Section: Admin = Expense Approvals | Developer = My Expenses */}
      <div className="card-surface p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-slate-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {hasRole('Admin') ? 'Expense Approvals (Awaiting Review)' : 'My Expenses'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!hasRole('Admin') && (
              <Link to="/expenses" className="btn-primary text-xs py-1.5 px-3">
                <Mic className="w-3.5 h-3.5" />
                Record Voice / Add Expense
              </Link>
            )}
            <Link to="/expenses" className="text-xs font-medium text-slate-600 dark:text-indigo-400 hover:underline">
              Open Expense Tracker
            </Link>
          </div>
        </div>

        {(() => {
          const rows = hasRole('Admin')
            ? expenses.filter((e) => ['Pending', 'Resubmitted'].includes(e.status)).slice(0, 6)
            : expenses.slice(0, 6);

          if (rows.length === 0) {
            return (
              <p className="text-xs text-slate-500 py-3">
                {hasRole('Admin')
                  ? 'No developer expenses awaiting approval.'
                  : 'You have not submitted any expenses yet.'}
              </p>
            );
          }

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {hasRole('Admin') && <th className="px-4 py-2.5 font-medium">Developer</th>}
                    <th className="px-4 py-2.5 font-medium">Project</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium">Description</th>
                    <th className="px-4 py-2.5 font-medium">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    {hasRole('Admin') && <th className="px-4 py-2.5 text-right font-medium">Quick Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((exp) => (
                    <tr key={exp._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      {hasRole('Admin') && <td className="px-4 py-2.5 font-medium">{exp.employeeName}</td>}
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                        {exp.projectId?.name || exp.projectName}
                      </td>
                      <td className="px-4 py-2.5">{exp.category}</td>
                      <td className="px-4 py-2.5">{exp.description}</td>
                      <td className="px-4 py-2.5 font-semibold">{formatCurrency(exp.amount, exp.currency || 'INR')}</td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800">
                          {exp.status}
                        </span>
                      </td>
                      {hasRole('Admin') && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.put(`/expenses/${exp._id}/status`, { status: 'Approved' });
                              setExpenses((prev) =>
                                prev.map((x) => (x._id === exp._id ? { ...x, status: 'Approved' } : x))
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[11px] hover:bg-emerald-500"
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
