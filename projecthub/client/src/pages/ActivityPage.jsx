import React, { useEffect, useState, useCallback } from 'react';
import { History } from 'lucide-react';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime } from '../utils/formatters';

export default function ActivityPage() {
  const [activities, setActivities] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [loading, setLoading] = useState(true);

  const loadActivities = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (projectId) params.projectId = projectId;
      const { data } = await api.get('/activities', { params });
      setActivities(data.activities || []);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(res.data.projects || []));
  }, []);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Activity History</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Role-scoped audit trail of project updates, tasks, repository uploads, and documents.
          </p>
        </div>

        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="input-field max-w-xs"
        >
          <option value="">All Authorized Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} ({p.projectId})
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading activity audit trail..." />
      ) : activities.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          No activities recorded yet.
        </div>
      ) : (
        <div className="card-surface divide-y divide-slate-200 dark:divide-slate-800">
          {activities.map((a) => (
            <div key={a._id} className="p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0 mt-0.5">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm">
                    <span className="font-semibold">{a.userName}</span> — {a.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-700 font-mono">
                      {a.action}
                    </span>
                    {a.projectId && <span>Project: {a.projectId.name}</span>}
                  </div>
                </div>
              </div>
              <span className="text-xs text-slate-400 shrink-0">{formatDateTime(a.timestamp)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
