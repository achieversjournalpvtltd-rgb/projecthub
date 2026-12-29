import React, { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';

const COLORS = ['#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#f43f5e'];

export default function ReportsPage() {
  const [projectsReport, setProjectsReport] = useState(null);
  const [tasksReport, setTasksReport] = useState(null);
  const [teamReport, setTeamReport] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/reports/projects'),
      api.get('/reports/tasks'),
      api.get('/reports/team'),
      api.get('/reports/dashboard'),
    ])
      .then(([pRes, tRes, teamRes, dRes]) => {
        setProjectsReport(pRes.data);
        setTasksReport(tRes.data);
        setTeamReport(teamRes.data);
        setDashboardData(dRes.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('ProjectHub — Analytics & Progress Report', 14, 18);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 25);

    autoTable(doc, {
      startY: 32,
      head: [['ID', 'Project Name', 'Status', 'Progress', 'Planned Days', 'Actual Days', 'Delayed']],
      body: (projectsReport?.projects || []).map((p) => [
        p.projectId,
        p.name,
        p.status,
        `${p.progress}%`,
        p.plannedDays,
        p.actualDays,
        p.isDelayed ? `Yes (${p.delayedDays}d)` : 'No',
      ]),
    });

    const afterProjectsY = doc.lastAutoTable.finalY + 10;
    autoTable(doc, {
      startY: afterProjectsY,
      head: [['Developer', 'Role', 'Projects', 'Tasks Done', 'Overdue', 'Completion Rate']],
      body: (teamReport?.workload || []).map((w) => [
        w.name,
        w.role,
        w.projectCount,
        `${w.completed}/${w.totalTasks}`,
        w.overdue,
        `${w.completionRate}%`,
      ]),
    });

    doc.save(`projecthub-report-${Date.now()}.pdf`);
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const projSheet = XLSX.utils.json_to_sheet(
      (projectsReport?.projects || []).map((p) => ({
        ProjectID: p.projectId,
        Name: p.name,
        Category: p.category,
        Manager: p.manager,
        Status: p.status,
        Priority: p.priority,
        ProgressPct: p.progress,
        PlannedDays: p.plannedDays,
        ActualDays: p.actualDays,
        DelayedDays: p.delayedDays,
      }))
    );
    const teamSheet = XLSX.utils.json_to_sheet(
      (teamReport?.workload || []).map((w) => ({
        Name: w.name,
        Email: w.email,
        Role: w.role,
        Projects: w.projectCount,
        TotalTasks: w.totalTasks,
        Completed: w.completed,
        InProgress: w.inProgress,
        Overdue: w.overdue,
        CompletionRatePct: w.completionRate,
      }))
    );
    XLSX.utils.book_append_sheet(wb, projSheet, 'Projects');
    XLSX.utils.book_append_sheet(wb, teamSheet, 'TeamWorkload');
    XLSX.writeFile(wb, `projecthub-report-${Date.now()}.xlsx`);
  };

  if (loading) return <LoadingSpinner label="Generating live reports..." />;

  const durationChart = (projectsReport?.projects || []).map((p) => ({
    name: p.name.length > 14 ? `${p.name.slice(0, 14)}…` : p.name,
    plannedDays: p.plannedDays,
    actualDays: p.actualDays,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Project completion, delay analysis, duration tracking, and developer workload exports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={exportPdf} className="btn-primary">
            <FileDown className="w-4 h-4" />
            Export PDF
          </button>
          <button type="button" onClick={exportExcel} className="btn-secondary">
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            Export Excel
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Average Project Progress</p>
          <p className="text-2xl font-bold mt-1 text-indigo-500">{projectsReport?.averageProgress || 0}%</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Completed Projects</p>
          <p className="text-2xl font-bold mt-1 text-emerald-500">{projectsReport?.completedProjects?.length || 0}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Delayed Projects</p>
          <p className="text-2xl font-bold mt-1 text-rose-500">{projectsReport?.delayedProjects?.length || 0}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Task Completion</p>
          <p className="text-2xl font-bold mt-1">
            {tasksReport?.completed || 0} / {tasksReport?.total || 0}
          </p>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold mb-4">Project Duration Analysis (Planned vs Actual Days)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={durationChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 12, color: '#fff' }} />
                <Legend />
                <Bar dataKey="plannedDays" fill="#6366f1" radius={[6, 6, 0, 0]} name="Planned Days" />
                <Bar dataKey="actualDays" fill="#06b6d4" radius={[6, 6, 0, 0]} name="Actual/Elapsed Days" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold mb-4">Task Status Breakdown</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={tasksReport?.byStatus || []}
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={88}
                  paddingAngle={4}
                >
                  {(tasksReport?.byStatus || []).map((entry, idx) => (
                    <Cell key={entry.status} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 12, color: '#fff' }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Monthly Activity */}
      <div className="card-surface p-5">
        <h3 className="text-sm font-semibold mb-4">Monthly Project & Task Completion Trend</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dashboardData?.charts?.monthlyProjectActivity || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 12, color: '#fff' }} />
              <Legend />
              <Bar dataKey="projects" fill="#3b82f6" radius={[6, 6, 0, 0]} name="Projects Created" />
              <Bar dataKey="tasksCompleted" fill="#10b981" radius={[6, 6, 0, 0]} name="Tasks Completed" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Project & Delay Table */}
      <div className="card-surface overflow-x-auto">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold">Project & Delay Report</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 dark:bg-navy-900 text-slate-500 uppercase">
            <tr>
              <th className="p-3.5">Project</th>
              <th className="p-3.5">Manager</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Progress</th>
              <th className="p-3.5">Expected End</th>
              <th className="p-3.5">Schedule Health</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {(projectsReport?.projects || []).map((p) => (
              <tr key={p._id}>
                <td className="p-3.5 font-semibold">{p.name} ({p.projectId})</td>
                <td className="p-3.5">{p.manager}</td>
                <td className="p-3.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] border ${getStatusBadgeClass(p.status)}`}>
                    {p.status}
                  </span>
                </td>
                <td className="p-3.5 font-semibold">{p.progress}%</td>
                <td className="p-3.5">{formatDate(p.expectedEndDate)}</td>
                <td className="p-3.5">
                  {p.isDelayed ? (
                    <span className="inline-flex items-center gap-1 text-rose-500 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Delayed {p.delayedDays}d
                    </span>
                  ) : (
                    <span className="text-emerald-500 font-medium">On Track</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Developer Workload Table */}
      <div className="card-surface overflow-x-auto">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold">Developer Workload Analysis</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 dark:bg-navy-900 text-slate-500 uppercase">
            <tr>
              <th className="p-3.5">Member</th>
              <th className="p-3.5">Role</th>
              <th className="p-3.5">Projects</th>
              <th className="p-3.5">Completed Tasks</th>
              <th className="p-3.5">In Progress</th>
              <th className="p-3.5">Overdue</th>
              <th className="p-3.5">Completion Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {(teamReport?.workload || []).map((w) => (
              <tr key={w._id}>
                <td className="p-3.5 font-semibold">{w.name}</td>
                <td className="p-3.5">{w.role}</td>
                <td className="p-3.5">{w.projectCount}</td>
                <td className="p-3.5">{w.completed}/{w.totalTasks}</td>
                <td className="p-3.5">{w.inProgress}</td>
                <td className={`p-3.5 ${w.overdue > 0 ? 'text-rose-500 font-semibold' : ''}`}>{w.overdue}</td>
                <td className="p-3.5 font-semibold text-indigo-500">{w.completionRate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
