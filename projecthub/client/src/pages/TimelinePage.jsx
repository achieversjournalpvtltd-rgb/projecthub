import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitBranch, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';

export default function TimelinePage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/projects')
      .then((res) => setProjects(res.data.projects || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner label="Loading project timelines..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Lifecycle Timeline</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Cross-project stage progression, expected vs actual dates, and delay indicators.
        </p>
      </div>

      <div className="space-y-5">
        {projects.map((p) => (
          <div key={p._id} className="card-surface p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-indigo-500" />
                  <Link to={`/projects/${p._id}`} className="text-base font-bold hover:text-indigo-500">
                    {p.name}
                  </Link>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getStatusBadgeClass(p.status)}`}>
                    {p.status}
                  </span>
                  {p.isDelayed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/30">
                      <AlertTriangle className="w-3 h-3" />
                      Delayed {p.delayedDays}d
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Start: {formatDate(p.startDate)} • Expected: {formatDate(p.expectedEndDate)} • Actual: {formatDate(p.actualEndDate)}
                </p>
              </div>
              <span className="text-sm font-bold text-indigo-600 dark:text-cyan-400">{p.progress}% Complete</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-10 gap-2">
              {(p.stages || []).map((s) => {
                const delayed =
                  s.status === 'Delayed' ||
                  (s.status !== 'Completed' && s.expectedEndDate && new Date(s.expectedEndDate) < new Date());
                return (
                  <div
                    key={s._id}
                    className={`p-2.5 rounded-xl border text-xs flex flex-col justify-between gap-1.5 ${
                      s.status === 'Completed'
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : delayed
                        ? 'bg-rose-500/10 border-rose-500/30'
                        : s.status === 'In Progress'
                        ? 'bg-indigo-500/10 border-indigo-500/30'
                        : 'bg-slate-50 dark:bg-navy-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[10px]">#{s.order}</span>
                      {s.status === 'Completed' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      ) : delayed ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </div>
                    <p className="font-medium leading-tight text-[11px] line-clamp-2">{s.name}</p>
                    <span className="text-[10px] text-slate-500">{s.progress}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
