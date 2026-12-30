import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Calendar, Users, Code2, FileText, AlertCircle } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function CreateProjectPage() {
  const { user, companies, activeCompanyId } = useAuth();
  const navigate = useNavigate();

  const [team, setTeam] = useState([]);
  const [companyWorkflow, setCompanyWorkflow] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    companyId: activeCompanyId !== 'all' ? activeCompanyId : user?.companyId || '',
    name: '',
    description: '',
    objectives: '',
    projectType: 'Project',
    category: '',
    clientName: '',
    technologies: 'React, Node.js, Express, MongoDB',
    startDate: new Date().toISOString().split('T')[0],
    expectedEndDate: '',
    actualEndDate: '',
    projectManager: user?._id || '',
    teamMembers: user?._id ? [user._id] : [],
    priority: 'Medium',
    status: 'Planning',
  });

  useEffect(() => {
    api
      .get('/team')
      .then((res) => setTeam(res.data.members || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const cid = form.companyId || (activeCompanyId !== 'all' ? activeCompanyId : user?.companyId || '');
    const endpoint = cid ? `/companies/${cid}/workflow` : '/companies/workflow';
    api
      .get(endpoint)
      .then((res) => setCompanyWorkflow(res.data.stages || []))
      .catch(() => setCompanyWorkflow([]));
  }, [form.companyId, activeCompanyId, user?.companyId]);

  const toggleMember = (id) => {
    setForm((prev) => {
      const exists = prev.teamMembers.includes(id);
      const nextMembers = exists
        ? prev.teamMembers.filter((m) => m !== id)
        : [...prev.teamMembers, id];
      const nextManager =
        exists && prev.projectManager === id
          ? nextMembers[0] || user?._id || ''
          : prev.projectManager || nextMembers[0] || '';
      return {
        ...prev,
        teamMembers: nextMembers,
        projectManager: nextManager,
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { data } = await api.post('/projects', {
        ...form,
        projectManager: form.projectManager || user._id,
      });
      navigate(`/projects/${data.project._id}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Projects
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Create New Project
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure project scope, 10-stage lifecycle schedule, technology stack, and developer assignments.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Project Identity & Scope */}
        <div className="card-surface p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <FileText className="w-4 h-4 text-slate-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              1. Project Overview & Scope
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {user?.role === 'Super Admin' && companies.length > 0 && (
              <div className="md:col-span-2">
                <label className="block text-xs font-medium mb-1.5">Company Workspace *</label>
                <select
                  required
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                  className="input-field"
                >
                  <option value="">-- Select Company --</option>
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.industryType})
                    </option>
                  ))}
                </select>
                {companyWorkflow.length > 0 && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Inherited Workflow ({companyWorkflow.length} stages):{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {companyWorkflow.map((s) => s.name).join(' → ')}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="md:col-span-2">
              <label className="block text-xs font-medium mb-1.5">Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Enterprise Order Management System or AI Bootcamp 2027"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Program / Project Type *</label>
              <select
                value={form.projectType}
                onChange={(e) => setForm({ ...form, projectType: e.target.value })}
                className="input-field"
              >
                <option value="Project">Project</option>
                <option value="Workshop / Educational Program">Workshop / Educational Program</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Category (Manual Entry) *</label>
              <input
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Type category manually (e.g. Web App, Printing, Workshop)..."
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Client / Organization Name</label>
              <input
                type="text"
                value={form.clientName}
                onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                placeholder="e.g. ABC Technologies or University"
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="input-field"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">Initial Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="input-field"
                >
                  <option value="Not Started">Not Started</option>
                  <option value="Planning">Planning</option>
                  <option value="In Progress">In Progress</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium mb-1.5">Project Description *</label>
              <textarea
                rows={4}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Provide a comprehensive overview of project goals, architecture, and deliverables..."
                className="input-field"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium mb-1.5">Project Objectives</label>
              <textarea
                rows={2}
                value={form.objectives}
                onChange={(e) => setForm({ ...form, objectives: e.target.value })}
                placeholder="Key success metrics, SLA targets, and milestone deliverables..."
                className="input-field"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Technology Stack & Timeline */}
        <div className="card-surface p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Calendar className="w-4 h-4 text-slate-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              2. Schedule & Technology Stack
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label className="block text-xs font-medium mb-1.5">Start Date *</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Expected Completion Date *</label>
              <input
                type="date"
                required
                value={form.expectedEndDate}
                onChange={(e) => setForm({ ...form, expectedEndDate: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Actual Completion Date (Optional)</label>
              <input
                type="date"
                value={form.actualEndDate}
                onChange={(e) => setForm({ ...form, actualEndDate: e.target.value })}
                className="input-field"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium mb-1.5 flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5" />
                Technology Stack (comma-separated)
              </label>
              <input
                type="text"
                value={form.technologies}
                onChange={(e) => setForm({ ...form, technologies: e.target.value })}
                placeholder="React, Node.js, Express, MongoDB, Tailwind CSS"
                className="input-field"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Ownership & Developer Assignment */}
        <div className="card-surface p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Users className="w-4 h-4 text-slate-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              3. Project Owner & Assigned Developers
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {user?.role === 'Super Admin' && companies.length > 0 && (
              <div className="md:col-span-2">
                <label className="block text-xs font-medium mb-1.5">Company Workspace *</label>
                <select
                  required
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                  className="input-field"
                >
                  <option value="">-- Select Company --</option>
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.industryType})
                    </option>
                  ))}
                </select>
                {companyWorkflow.length > 0 && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Inherited Workflow ({companyWorkflow.length} stages):{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {companyWorkflow.map((s) => s.name).join(' → ')}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="md:col-span-2">
              <label className="block text-xs font-medium mb-2">
                1. Select Project Team Members *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {team.map((m) => {
                  const selected = form.teamMembers.includes(m._id);
                  return (
                    <label
                      key={m._id}
                      className={`flex items-center justify-between gap-2 p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-100 dark:border-indigo-500 dark:bg-indigo-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleMember(m._id)}
                          className="rounded text-slate-900 dark:text-indigo-500"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{m.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{m.jobTitle || m.email}</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-200 dark:bg-slate-800 shrink-0">
                        {m.role}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                2. Allocate Project Manager (from selected team members) *
              </label>
              <select
                required
                value={form.projectManager || ''}
                onChange={(e) => setForm({ ...form, projectManager: e.target.value })}
                className="input-field"
              >
                <option value="" disabled>
                  Select Project Manager from team
                </option>
                {team
                  .filter((m) => form.teamMembers.includes(m._id))
                  .map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} ({m.role} — {m.email})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Lifecycle &amp; Quotation Note</label>
              <div className="px-3.5 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                10 lifecycle stages and repository will be initialized automatically. Quotation &amp; budget are updated only via Quotation PDF Extraction.
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link to="/projects" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" disabled={saving} className="btn-primary px-6">
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Creating Project...' : 'Create Project'}
          </button>
        </div>
      </form>
    </div>
  );
}
