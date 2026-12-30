import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Receipt, Clock, FileSpreadsheet, Check, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime } from '../utils/formatters';

const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function ApprovalsPage() {
  const [data, setData] = useState({ pendingExpenses: [], pendingAttendance: [], pendingQuotations: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const res = await api.get('/operations/approvals');
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load approvals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
    const onSwitch = () => loadApprovals();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, []);

  const handleAttendanceAction = async (id, action) => {
    try {
      await api.put(`/attendance/${id}/correction`, { action });
      setMessage(`Attendance correction ${action.toLowerCase()}.`);
      await loadApprovals();
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed.');
    }
  };

  if (loading) return <LoadingSpinner text="Loading approvals queue..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Approvals Queue</h1>
        <p className="text-sm text-slate-500">Centralized review queue for expenses, attendance corrections, and quotations.</p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Pending', value: data.counts?.total || 0, icon: ClipboardCheck },
          { label: 'Expenses', value: data.counts?.expenses || 0, icon: Receipt },
          { label: 'Attendance Corrections', value: data.counts?.attendance || 0, icon: Clock },
          { label: 'Quotations', value: data.counts?.quotations || 0, icon: FileSpreadsheet },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-slate-500">{k.label}</span>
                <Icon className="w-4 h-4 text-[#163b76]" />
              </div>
              <p className="text-2xl font-bold">{k.value}</p>
            </div>
          );
        })}
      </div>

      {/* Pending Expenses */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-semibold text-sm">Pending Expenses ({data.pendingExpenses.length})</h2>
          <Link to="/expenses" className="text-xs font-medium text-[#163b76] hover:underline">
            Review in Expenses →
          </Link>
        </div>
        {data.pendingExpenses.length === 0 ? (
          <p className="p-6 text-sm text-center text-slate-500">No pending expense approvals.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.pendingExpenses.map((ex) => (
              <div key={ex._id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold">{ex.description || ex.category}</p>
                  <p className="text-xs text-slate-500">
                    {ex.developerId?.name} • {ex.projectId?.name || 'General'} • {ex.category}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{fmt(ex.amount)}</p>
                  <p className="text-xs text-amber-600 font-medium">{ex.status}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Attendance Corrections */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-semibold text-sm">Attendance Correction Requests ({data.pendingAttendance.length})</h2>
        </div>
        {data.pendingAttendance.length === 0 ? (
          <p className="p-6 text-sm text-center text-slate-500">No pending attendance corrections.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.pendingAttendance.map((att) => (
              <div key={att._id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold">{att.userId?.name} — {att.date}</p>
                  <p className="text-xs text-slate-500">{att.correctionRequest?.reason}</p>
                  <p className="text-[11px] text-slate-400">Updated {formatDateTime(att.updatedAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAttendanceAction(att._id, 'Approved')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttendanceAction(att._id, 'Rejected')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Quotations */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-semibold text-sm">Quotations Pending Confirmation ({data.pendingQuotations.length})</h2>
          <Link to="/quotations" className="text-xs font-medium text-[#163b76] hover:underline">
            Review in Quotations →
          </Link>
        </div>
        {data.pendingQuotations.length === 0 ? (
          <p className="p-6 text-sm text-center text-slate-500">No quotations awaiting review.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.pendingQuotations.map((q) => (
              <div key={q._id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold">{q.quotationNumber || q.originalFilename || 'Quotation PDF'}</p>
                  <p className="text-xs text-slate-500">
                    {q.clientName || 'Unknown Client'} • Uploaded by {q.uploadedBy?.name || '—'}
                  </p>
                </div>
                <p className="font-bold">{fmt(q.totalAmount)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
