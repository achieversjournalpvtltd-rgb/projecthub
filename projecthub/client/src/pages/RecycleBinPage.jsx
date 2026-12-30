import React, { useEffect, useState } from 'react';
import { Trash2, RotateCcw, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime } from '../utils/formatters';

export default function RecycleBinPage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadBin = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/operations/recycle-bin');
      setProjects(data.projects || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load recycle bin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBin();
    const onSwitch = () => loadBin();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, []);

  const handleRestore = async (p) => {
    try {
      const { data } = await api.post(`/operations/recycle-bin/${p._id}/restore`);
      setMessage(data.message);
      await loadBin();
    } catch (err) {
      setError(err.response?.data?.message || 'Restore failed.');
    }
  };

  const handlePurge = async (p) => {
    if (!window.confirm(`Permanently delete "${p.name}" and all its tasks/files? This cannot be undone.`)) return;
    try {
      const { data } = await api.delete(`/operations/recycle-bin/${p._id}/purge`);
      setMessage(data.message);
      await loadBin();
    } catch (err) {
      setError(err.response?.data?.message || 'Permanent delete failed.');
    }
  };

  if (loading) return <LoadingSpinner text="Loading recycle bin..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Recycle Bin</h1>
        <p className="text-sm text-slate-500">Restore cancelled or deleted projects without losing history, or purge permanently.</p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {projects.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Trash2 className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            <p className="text-sm">Recycle Bin is empty.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Project</th>
                  <th className="px-4 py-3 text-left font-semibold">Type</th>
                  <th className="px-4 py-3 text-left font-semibold">Deleted By</th>
                  <th className="px-4 py-3 text-left font-semibold">Deleted At</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {projects.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.projectId}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{p.projectType || 'Project'}</td>
                    <td className="px-4 py-3 text-xs">{p.deletedBy?.name || '—'}</td>
                    <td className="px-4 py-3 text-xs">{p.deletedAt ? formatDateTime(p.deletedAt) : '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleRestore(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePurge(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" /> Delete Forever
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
