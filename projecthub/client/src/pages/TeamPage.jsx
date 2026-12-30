import React, { useEffect, useState, useCallback } from 'react';
import { UserPlus, Mail, Shield, Trash2, Edit3, Briefcase } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';

export default function TeamPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('Admin');

  const [members, setMembers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'Employee',
    jobTitle: '',
    department: '',
    password: 'Password@123',
    projectIds: [],
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [teamRes, projRes] = await Promise.all([api.get('/team'), api.get('/projects')]);
      setMembers(teamRes.data.members || []);
      setProjects(projRes.data.projects || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleInvite = async (e) => {
    e.preventDefault();
    try {
      await api.post('/team', form);
      setInviteOpen(false);
      setForm({
        name: '',
        email: '',
        role: 'Employee',
        jobTitle: '',
        department: '',
        password: 'Password@123',
        projectIds: [],
      });
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add team member.');
    }
  };

  const handleUpdateMember = async (e) => {
    e.preventDefault();
    if (!selectedMember) return;
    try {
      await api.put(`/team/${selectedMember._id}`, {
        name: selectedMember.name,
        role: selectedMember.role,
        jobTitle: selectedMember.jobTitle,
        department: selectedMember.department,
        projectIds: selectedMember.projectIds || [],
      });
      setSelectedMember(null);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update member.');
    }
  };

  const handleDeleteMember = async (m) => {
    if (!window.confirm(`Remove team member ${m.name}?`)) return;
    try {
      await api.delete(`/team/${m._id}`);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to remove member.');
    }
  };

  if (loading) return <LoadingSpinner label="Loading employees..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Employees</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage employee accounts, roles, and project assignments.
          </p>
        </div>

        {isAdmin && (
          <button type="button" onClick={() => setInviteOpen(true)} className="btn-primary text-xs">
            <UserPlus className="w-4 h-4" />
            Add Employee
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {members.map((m) => (
          <div key={m._id} className="card-surface p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-slate-900 dark:bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0 text-sm">
                  {m.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{m.name}</h3>
                  <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                    <Mail className="w-3 h-3" /> {m.email}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {m.role}
              </span>
            </div>

            <div className="text-xs text-slate-500 flex items-center gap-4">
              <span className="flex items-center gap-1">
                <Briefcase className="w-3.5 h-3.5" /> {m.jobTitle || 'Engineer'}
              </span>
              <span className="flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" /> {m.department || 'Engineering'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <p className="font-bold text-sm">{m.assignedProjectsCount}</p>
                <p className="text-[10px] text-slate-500">Projects</p>
              </div>
              <div>
                <p className="font-bold text-sm">{m.completedTasks}/{m.totalTasks}</p>
                <p className="text-[10px] text-slate-500">Tasks Done</p>
              </div>
              <div>
                <p className="font-bold text-sm text-emerald-600 dark:text-emerald-400">{m.completionRate}%</p>
                <p className="text-[10px] text-slate-500">Rate</p>
              </div>
            </div>

            {isAdmin && (
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedMember({
                      ...m,
                      projectIds: (m.assignedProjects || []).map((p) => p._id),
                    })
                  }
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Manage
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMember(m)}
                  className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add Member Modal */}
      <Modal isOpen={inviteOpen} onClose={() => setInviteOpen(false)} title="Add Team Member">
        <form onSubmit={handleInvite} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Access Level *</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="input-field"
              >
                <option value="Employee">Employee</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Employee Role / Designation *</label>
              <input
                type="text"
                required
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                placeholder="e.g. Designer, Manager, Sales, Engineer..."
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Department</label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="e.g. Operations, Design, Finance, IT..."
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Initial Temporary Password</label>
              <input
                type="text"
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1.5">Assign to Projects</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-32 overflow-y-auto p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                {projects.map((p) => (
                  <label key={p._id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.projectIds.includes(p._id)}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          projectIds: prev.projectIds.includes(p._id)
                            ? prev.projectIds.filter((id) => id !== p._id)
                            : [...prev.projectIds, p._id],
                        }))
                      }
                      className="rounded text-slate-900 dark:text-indigo-600"
                    />
                    <span className="truncate">{p.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setInviteOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Add Member
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Member Modal */}
      <Modal
        isOpen={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title={`Manage Member: ${selectedMember?.name || ''}`}
      >
        {selectedMember && (
          <form onSubmit={handleUpdateMember} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={selectedMember.name}
                  onChange={(e) => setSelectedMember({ ...selectedMember, name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Access Level</label>
                <select
                  value={selectedMember.role === 'Developer' ? 'Employee' : selectedMember.role}
                  onChange={(e) => setSelectedMember({ ...selectedMember, role: e.target.value })}
                  className="input-field"
                >
                  <option value="Employee">Employee</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Employee Role / Designation</label>
                <input
                  type="text"
                  required
                  value={selectedMember.jobTitle || ''}
                  onChange={(e) => setSelectedMember({ ...selectedMember, jobTitle: e.target.value })}
                  placeholder="e.g. Designer, Manager, Accountant..."
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Department</label>
                <input
                  type="text"
                  value={selectedMember.department || ''}
                  onChange={(e) => setSelectedMember({ ...selectedMember, department: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1.5">Assign Projects</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-32 overflow-y-auto p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                  {projects.map((p) => (
                    <label key={p._id} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(selectedMember.projectIds || []).includes(p._id)}
                        onChange={() =>
                          setSelectedMember((prev) => ({
                            ...prev,
                            projectIds: (prev.projectIds || []).includes(p._id)
                              ? prev.projectIds.filter((id) => id !== p._id)
                              : [...(prev.projectIds || []), p._id],
                          }))
                        }
                        className="rounded text-slate-900 dark:text-indigo-600"
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setSelectedMember(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
