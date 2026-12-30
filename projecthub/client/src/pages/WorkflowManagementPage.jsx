import React, { useEffect, useState } from 'react';
import { GitBranch, Plus, Trash2, ArrowUp, ArrowDown, Save, ArrowRight } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';

const COLOR_PRESETS = ['#163b76', '#2563eb', '#0891b2', '#059669', '#d97706', '#dc2626', '#7c3aed', '#475569'];

export default function WorkflowManagementPage() {
  const { user, activeCompanyId } = useAuth();
  const canEdit = user?.role === 'Admin' || user?.role === 'Super Admin';

  const [companyName, setCompanyName] = useState('');
  const [companyId, setCompanyId] = useState(null);
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadWorkflow = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/companies/workflow');
      setCompanyId(data.companyId);
      setCompanyName(data.companyName || '');
      setStages(data.stages || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load company workflow.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkflow();
    const onSwitch = () => loadWorkflow();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, [activeCompanyId]);

  const addStage = () => {
    setStages((prev) => [
      ...prev,
      {
        order: prev.length + 1,
        name: '',
        description: '',
        color: COLOR_PRESETS[prev.length % COLOR_PRESETS.length],
      },
    ]);
  };

  const updateStage = (idx, field, val) => {
    setStages((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: val } : s)));
  };

  const removeStage = (idx) => {
    setStages((prev) => prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 })));
  };

  const moveStage = (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= stages.length) return;
    setStages((prev) => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy.map((s, i) => ({ ...s, order: i + 1 }));
    });
  };

  const handleSave = async () => {
    if (!companyId) {
      setError('Please select a specific company workspace in the sidebar before saving a workflow.');
      return;
    }
    const valid = stages.filter((s) => s.name.trim());
    if (valid.length === 0) {
      setError('Add at least one workflow stage.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { data } = await api.put('/companies/workflow', { stages: valid });
      setStages(data.stages || []);
      setMessage(data.message || 'Workflow saved.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save workflow.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner text="Loading workflow..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Workflow Management</h1>
          <p className="text-sm text-slate-500">
            Independent workflow pipeline for <strong>{companyName || 'your company'}</strong>. New projects automatically inherit these stages.
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={addStage}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-slate-800 text-sm font-medium hover:bg-slate-50"
            >
              <Plus className="w-4 h-4" /> Add Stage
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Workflow'}
            </button>
          </div>
        )}
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* Visual Flow Preview */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500 mb-3">
          <GitBranch className="w-4 h-4 text-[#163b76]" /> Live Pipeline Preview
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stages.length === 0 ? (
            <p className="text-sm text-slate-400">No stages defined yet.</p>
          ) : (
            stages.map((s, idx) => (
              <React.Fragment key={idx}>
                <div
                  className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold shadow-sm"
                  style={{ backgroundColor: s.color || '#163b76' }}
                  title={s.description || s.name}
                >
                  {idx + 1}. {s.name || 'Untitled Stage'}
                </div>
                {idx < stages.length - 1 && <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />}
              </React.Fragment>
            ))
          )}
        </div>
      </div>

      {/* Stage Editor */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {stages.map((stage, idx) => (
          <div key={idx} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <span
                className="w-7 h-7 rounded-lg text-white text-xs font-bold flex items-center justify-center"
                style={{ backgroundColor: stage.color || '#163b76' }}
              >
                {idx + 1}
              </span>
              {canEdit && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveStage(idx, -1)}
                    className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === stages.length - 1}
                    onClick={() => moveStage(idx, 1)}
                    className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                disabled={!canEdit}
                value={stage.name}
                onChange={(e) => updateStage(idx, 'name', e.target.value)}
                placeholder="Stage name (e.g., Design)"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium"
              />
              <input
                disabled={!canEdit}
                value={stage.description || ''}
                onChange={(e) => updateStage(idx, 'description', e.target.value)}
                placeholder="Stage description / notes"
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            {canEdit && (
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="color"
                  value={stage.color || '#163b76'}
                  onChange={(e) => updateStage(idx, 'color', e.target.value)}
                  className="w-9 h-9 rounded border border-slate-300 cursor-pointer"
                  title="Stage color"
                />
                <button
                  type="button"
                  onClick={() => removeStage(idx)}
                  className="p-2 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                  title="Delete stage"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
