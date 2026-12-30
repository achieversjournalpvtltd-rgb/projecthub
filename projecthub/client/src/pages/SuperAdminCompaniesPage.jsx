import React, { useEffect, useState, useMemo } from 'react';
import { Building2, Plus, Users, FolderKanban, CheckCircle2, Ban, ArrowRight, Pencil } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import SortableHeader from '../components/SortableHeader';
import LoadingSpinner from '../components/LoadingSpinner';
import { useNavigate } from 'react-router-dom';

const DEFAULT_MODULES = {
  projects: true,
  tasks: true,
  customers: true,
  attendance: true,
  payroll: true,
  expenses: true,
  quotations: true,
  approvals: true,
  repository: true,
  recycleBin: true,
};

export default function SuperAdminCompaniesPage() {
  const { switchCompany, refreshCompanies } = useAuth();
  const navigate = useNavigate();

  const [companies, setCompanies] = useState([]);
  const [summary, setSummary] = useState({});
  const [industries, setIndustries] = useState([]);
  const [defaultWorkflows, setDefaultWorkflows] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'createdAt', dir: 'desc' });
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    industryType: 'IT & Software',
    contactEmail: '',
    contactPhone: '',
    address: '',
    employeeLimit: 50,
    workflowText: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
    enabledModules: { ...DEFAULT_MODULES },
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [compRes, tplRes] = await Promise.all([
        api.get('/companies'),
        api.get('/companies/templates'),
      ]);
      setCompanies(compRes.data.companies || []);
      setSummary(compRes.data.summary || {});
      setIndustries(tplRes.data.industries || []);
      setDefaultWorkflows(tplRes.data.defaultWorkflows || {});
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load companies.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    const ind = industries[0] || 'IT & Software';
    setEditing(null);
    setForm({
      name: '',
      industryType: ind,
      contactEmail: '',
      contactPhone: '',
      address: '',
      employeeLimit: 50,
      workflowText: (defaultWorkflows[ind] || []).join('\n'),
      adminName: '',
      adminEmail: '',
      adminPassword: '',
      enabledModules: { ...DEFAULT_MODULES },
    });
    setModalOpen(true);
    setError('');
  };

  const openEditModal = (c) => {
    setEditing(c);
    setForm({
      name: c.name || '',
      industryType: c.industryType || 'General Business',
      contactEmail: c.contactEmail || '',
      contactPhone: c.contactPhone || '',
      address: c.address || '',
      employeeLimit: c.employeeLimit || 50,
      workflowText: (c.workflowStages || []).join('\n'),
      adminName: c.adminUser?.name || '',
      adminEmail: c.adminUser?.email || '',
      adminPassword: '',
      enabledModules: { ...DEFAULT_MODULES, ...(c.enabledModules || {}) },
    });
    setModalOpen(true);
    setError('');
  };

  const handleIndustryChange = (ind) => {
    setForm((prev) => ({
      ...prev,
      industryType: ind,
      workflowText: editing ? prev.workflowText : (defaultWorkflows[ind] || []).join('\n'),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const workflowStages = form.workflowText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editing) {
        await api.put(`/companies/${editing._id}`, {
          name: form.name,
          industryType: form.industryType,
          contactEmail: form.contactEmail,
          contactPhone: form.contactPhone,
          address: form.address,
          employeeLimit: Number(form.employeeLimit) || 50,
          workflowStages,
          enabledModules: form.enabledModules,
        });
        setMessage(`Updated "${form.name}" successfully.`);
      } else {
        await api.post('/companies', {
          name: form.name,
          industryType: form.industryType,
          contactEmail: form.contactEmail,
          contactPhone: form.contactPhone,
          address: form.address,
          employeeLimit: Number(form.employeeLimit) || 50,
          workflowStages,
          enabledModules: form.enabledModules,
          adminName: form.adminName,
          adminEmail: form.adminEmail,
          adminPassword: form.adminPassword,
        });
        setMessage(`Created company workspace "${form.name}".`);
      }
      setModalOpen(false);
      await loadData();
      refreshCompanies();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save company.');
    }
  };

  const toggleStatus = async (c) => {
    try {
      const { data } = await api.delete(`/companies/${c._id}`);
      setMessage(data.message);
      await loadData();
      refreshCompanies();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update status.');
    }
  };

  const handleOpenWorkspace = (c) => {
    switchCompany(c._id);
    navigate('/dashboard');
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = companies.filter((c) => {
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.industryType?.toLowerCase().includes(q) ||
        c.contactEmail?.toLowerCase().includes(q) ||
        c.adminUser?.email?.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const av = a[sortConfig.key] ?? '';
      const bv = b[sortConfig.key] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortConfig.dir === 'asc' ? av - bv : bv - av;
      }
      return sortConfig.dir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [companies, search, sortConfig]);

  if (loading) return <LoadingSpinner text="Loading platform companies..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Platform Command Centre</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage multi-industry company workspaces, custom workflows, modules, and administrators.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Company
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Companies', value: summary.totalCompanies || 0, icon: Building2, color: 'text-[#163b76]' },
          { label: 'Active Workspaces', value: summary.activeCompanies || 0, icon: CheckCircle2, color: 'text-emerald-600' },
          { label: 'Total Employees', value: summary.totalEmployees || 0, icon: Users, color: 'text-blue-600' },
          { label: 'Total Projects / Jobs', value: summary.totalProjects || 0, icon: FolderKanban, color: 'text-indigo-600' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <Icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">{kpi.value}</p>
            </div>
          );
        })}
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="font-semibold text-sm">Registered Companies ({filtered.length})</h2>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, industry, admin..."
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm w-full sm:w-64"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 uppercase">
              <tr>
                <SortableHeader label="Company" sortKey="name" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Industry" sortKey="industryType" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Employees" sortKey="employeeCount" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Projects" sortKey="projectCount" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-left font-semibold">Admin</th>
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No companies created yet. Click <strong>New Company</strong> to onboard your first organization.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      <button
                        type="button"
                        onClick={() => handleOpenWorkspace(c)}
                        className="text-left hover:text-[#163b76] hover:underline"
                      >
                        {c.name}
                      </button>
                      <div className="flex items-center gap-2 text-[11px] font-normal text-slate-500 mt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            switchCompany(c._id);
                            navigate('/workflow');
                          }}
                          className="text-[#163b76] hover:underline"
                        >
                          Workflow ({c.workflowStages?.length || 0})
                        </button>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={() => {
                            switchCompany(c._id);
                            navigate('/attendance/settings');
                          }}
                          className="text-[#163b76] hover:underline"
                        >
                          Attendance Settings
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.industryType}</td>
                    <td className="px-4 py-3">
                      {c.employeeCount} / {c.employeeLimit}
                    </td>
                    <td className="px-4 py-3">
                      {c.projectCount} ({c.activeProjectCount} active)
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {c.adminUser ? (
                        <>
                          <div className="font-medium text-slate-900 dark:text-white">{c.adminUser.name}</div>
                          <div>{c.adminUser.email}</div>
                        </>
                      ) : (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                          c.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenWorkspace(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-[#163b76] hover:bg-blue-100 text-xs font-medium"
                        >
                          Open <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-600"
                          title="Edit company"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(c)}
                          className="p-1.5 rounded-md border border-slate-200 hover:bg-rose-50 text-rose-600"
                          title={c.status === 'Active' ? 'Suspend' : 'Activate'}
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Company Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create New Company Workspace'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Company Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                placeholder="e.g., Birthmark Printing Press"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Industry Template *</label>
              <select
                value={form.industryType}
                onChange={(e) => handleIndustryChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {industries.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Contact Email</label>
              <input
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Employee Limit</label>
              <input
                type="number"
                min={1}
                value={form.employeeLimit}
                onChange={(e) => setForm({ ...form, employeeLimit: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              Custom Workflow Stages (one per line)
            </label>
            <textarea
              rows={4}
              value={form.workflowText}
              onChange={(e) => setForm({ ...form, workflowText: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-2">Enabled Modules</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {Object.keys(DEFAULT_MODULES).map((key) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form.enabledModules[key])}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        enabledModules: { ...form.enabledModules, [key]: e.target.checked },
                      })
                    }
                  />
                  <span className="capitalize">{key}</span>
                </label>
              ))}
            </div>
          </div>

          {!editing && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold mb-2 text-slate-700 dark:text-slate-300">
                Assign Company Administrator (Optional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  placeholder="Admin Full Name"
                  value={form.adminName}
                  onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <input
                  type="email"
                  placeholder="admin@company.com"
                  value={form.adminEmail}
                  onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <input
                  type="text"
                  placeholder="Temp password (default admin123)"
                  value={form.adminPassword}
                  onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium"
            >
              {editing ? 'Save Changes' : 'Create Company'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
