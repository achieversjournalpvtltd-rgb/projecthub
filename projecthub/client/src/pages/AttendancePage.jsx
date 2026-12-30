import React, { useEffect, useState, useMemo } from 'react';
import { Clock, LogIn, LogOut, AlertCircle, Check, X } from 'lucide-react';
import api from '../services/api';
import Modal from '../components/Modal';
import SortableHeader from '../components/SortableHeader';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime } from '../utils/formatters';

function formatMinutes(m) {
  if (!m) return '—';
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export default function AttendancePage() {
  const [records, setRecords] = useState([]);
  const [myToday, setMyToday] = useState(null);
  const [today, setToday] = useState('');
  const [canManage, setCanManage] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [corrOpen, setCorrOpen] = useState(false);
  const [corrForm, setCorrForm] = useState({ date: '', reason: '' });
  const [sortConfig, setSortConfig] = useState({ key: 'date', dir: 'desc' });

  const loadAttendance = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/attendance', { params: { month } });
      setRecords(data.records || []);
      setMyToday(data.myToday || null);
      setToday(data.today || '');
      setCanManage(Boolean(data.canManage));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttendance();
    const onSwitch = () => loadAttendance();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, [month]);

  const handleCheckIn = async () => {
    setError('');
    try {
      await api.post('/attendance/check-in');
      setMessage('Checked in successfully.');
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || 'Check-in failed.');
    }
  };

  const handleCheckOut = async () => {
    setError('');
    try {
      await api.post('/attendance/check-out');
      setMessage('Checked out successfully.');
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || 'Check-out failed.');
    }
  };

  const submitCorrection = async (e) => {
    e.preventDefault();
    try {
      await api.post('/attendance/correction', corrForm);
      setCorrOpen(false);
      setMessage('Correction request submitted for Admin review.');
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit correction.');
    }
  };

  const reviewCorrection = async (id, action) => {
    try {
      await api.put(`/attendance/${id}/correction`, { action });
      setMessage(`Correction ${action.toLowerCase()}.`);
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update correction.');
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));
  };

  const sortedRecords = useMemo(() => {
    return [...records].sort((a, b) => {
      const av = sortConfig.key === 'userName' ? a.userId?.name || '' : a[sortConfig.key] || '';
      const bv = sortConfig.key === 'userName' ? b.userId?.name || '' : b[sortConfig.key] || '';
      return sortConfig.dir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [records, sortConfig]);

  if (loading) return <LoadingSpinner text="Loading attendance..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Attendance & Punch Log</h1>
          <p className="text-sm text-slate-500">Track daily check-in/out times, hours worked, and correction requests.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="button"
            onClick={() => {
              setCorrForm({ date: today, reason: '' });
              setCorrOpen(true);
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-slate-800 text-sm font-medium hover:bg-slate-50"
          >
            Request Correction
          </button>
        </div>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* Today's Punch Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-indigo-500/20 text-[#163b76] dark:text-indigo-400 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Today ({today})</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
              {myToday?.checkIn ? `In: ${formatDateTime(myToday.checkIn)}` : 'Not checked in yet'}
              {myToday?.checkOut ? ` • Out: ${formatDateTime(myToday.checkOut)} (${formatMinutes(myToday.workMinutes)})` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!myToday?.checkIn && (
            <button
              type="button"
              onClick={handleCheckIn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
            >
              <LogIn className="w-4 h-4" /> Check In
            </button>
          )}
          {myToday?.checkIn && !myToday?.checkOut && (
            <button
              type="button"
              onClick={handleCheckOut}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium"
            >
              <LogOut className="w-4 h-4" /> Check Out
            </button>
          )}
          {myToday?.checkIn && myToday?.checkOut && (
            <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
              Completed Shift ({myToday.status})
            </span>
          )}
        </div>
      </div>

      {/* Attendance Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 uppercase">
              <tr>
                <SortableHeader label="Date" sortKey="date" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Employee" sortKey="userName" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-left font-semibold">Check In</th>
                <th className="px-4 py-3 text-left font-semibold">Check Out</th>
                <SortableHeader label="Hours" sortKey="workMinutes" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-left font-semibold">Correction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No attendance records for {month}.
                  </td>
                </tr>
              ) : (
                sortedRecords.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium">{r.date}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.userId?.name || '—'}</div>
                      <div className="text-xs text-slate-500">{r.userId?.department}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{r.checkIn ? formatDateTime(r.checkIn) : '—'}</td>
                    <td className="px-4 py-3 text-xs">{r.checkOut ? formatDateTime(r.checkOut) : '—'}</td>
                    <td className="px-4 py-3">{formatMinutes(r.workMinutes)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                          r.status === 'Present'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'Late'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.correctionRequest?.requested ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                            {r.correctionRequest.status}
                          </span>
                          {canManage && r.correctionRequest.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => reviewCorrection(r._id, 'Approved')}
                                className="p-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                title="Approve"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => reviewCorrection(r._id, 'Rejected')}
                                className="p-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                                title="Reject"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={corrOpen} onClose={() => setCorrOpen(false)} title="Request Attendance Correction">
        <form onSubmit={submitCorrection} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Date *</label>
            <input
              type="date"
              required
              value={corrForm.date}
              onChange={(e) => setCorrForm({ ...corrForm, date: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Reason *</label>
            <textarea
              required
              rows={3}
              value={corrForm.reason}
              onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })}
              placeholder="Explain the missed punch or timing correction..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrOpen(false)} className="px-4 py-2 rounded-lg border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#163b76] text-white text-sm font-medium">
              Submit Request
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
