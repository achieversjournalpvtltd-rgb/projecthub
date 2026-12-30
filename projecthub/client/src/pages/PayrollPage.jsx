import React, { useEffect, useState, useMemo } from 'react';
import { Wallet, Plus, Printer, Pencil } from 'lucide-react';
import api from '../services/api';
import Modal from '../components/Modal';
import SortableHeader from '../components/SortableHeader';
import LoadingSpinner from '../components/LoadingSpinner';

const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function PayrollPage() {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [records, setRecords] = useState([]);
  const [totals, setTotals] = useState({});
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [slip, setSlip] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'netPay', dir: 'desc' });

  const loadPayroll = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/payroll', { params: { month } });
      setRecords(data.records || []);
      setTotals(data.totals || {});
      setCanManage(Boolean(data.canManage));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load payroll.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayroll();
    const onSwitch = () => loadPayroll();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, [month]);

  const handleGenerate = async () => {
    setError('');
    try {
      const { data } = await api.post('/payroll/generate', { month });
      setMessage(data.message);
      await loadPayroll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate payroll.');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/payroll/${editing._id}`, {
        baseSalary: Number(editing.baseSalary),
        divisor: Number(editing.divisor),
        lopDays: Number(editing.lopDays),
        overtimeHours: Number(editing.overtimeHours),
        bonuses: Number(editing.bonuses),
        otherDeductions: Number(editing.otherDeductions),
        status: editing.status,
        notes: editing.notes || '',
      });
      setEditing(null);
      setMessage('Payroll record updated.');
      await loadPayroll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update payroll.');
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));
  };

  const sorted = useMemo(() => {
    return [...records].sort((a, b) => {
      const av = sortConfig.key === 'employee' ? a.userId?.name || '' : a[sortConfig.key] ?? 0;
      const bv = sortConfig.key === 'employee' ? b.userId?.name || '' : b[sortConfig.key] ?? 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortConfig.dir === 'asc' ? av - bv : bv - av;
      }
      return sortConfig.dir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [records, sortConfig]);

  if (loading) return <LoadingSpinner text="Loading payroll..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payroll & Salary Slips</h1>
          <p className="text-sm text-slate-500">Monthly salary review with divisor, LOP, overtime, deductions, and slips.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          {canManage && (
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium"
            >
              <Plus className="w-4 h-4" /> Generate Month
            </button>
          )}
        </div>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Records', value: totals.count || 0 },
          { label: 'Gross Pay', value: fmt(totals.totalGross) },
          { label: 'Deductions', value: fmt(totals.totalDeductions) },
          { label: 'Net Payable', value: fmt(totals.totalNetPay) },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-500">{k.label}</span>
              <Wallet className="w-4 h-4 text-[#163b76]" />
            </div>
            <p className="text-xl font-bold text-slate-900 dark:text-white">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 uppercase">
              <tr>
                <SortableHeader label="Employee" sortKey="employee" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Base Salary" sortKey="baseSalary" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Days Present" sortKey="daysPresent" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="LOP" sortKey="lopDeduction" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="OT / Bonus" sortKey="overtimePay" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Net Pay" sortKey="netPay" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No payroll records for {month}.
                  </td>
                </tr>
              ) : (
                sorted.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.userId?.name || '—'}</div>
                      <div className="text-xs text-slate-500">{r.userId?.department}</div>
                    </td>
                    <td className="px-4 py-3">{fmt(r.baseSalary)}</td>
                    <td className="px-4 py-3">{r.daysPresent}</td>
                    <td className="px-4 py-3 text-rose-600">{fmt(r.lopDeduction)}</td>
                    <td className="px-4 py-3 text-emerald-600">{fmt((r.overtimePay || 0) + (r.bonuses || 0))}</td>
                    <td className="px-4 py-3 font-bold">{fmt(r.netPay)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                          r.status === 'Paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'Approved'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSlip(r)}
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                          title="Salary Slip"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setEditing({ ...r })}
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#163b76]"
                            title="Edit Payroll"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title="Edit Payroll Record">
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Base Salary</label>
                <input type="number" value={editing.baseSalary} onChange={(e) => setEditing({ ...editing, baseSalary: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Divisor (Days)</label>
                <input type="number" min={1} max={31} value={editing.divisor} onChange={(e) => setEditing({ ...editing, divisor: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">LOP Days</label>
                <input type="number" step="0.5" value={editing.lopDays} onChange={(e) => setEditing({ ...editing, lopDays: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">OT Hours</label>
                <input type="number" step="0.5" value={editing.overtimeHours} onChange={(e) => setEditing({ ...editing, overtimeHours: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bonuses</label>
                <input type="number" value={editing.bonuses} onChange={(e) => setEditing({ ...editing, bonuses: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Other Deductions</label>
                <input type="number" value={editing.otherDeductions} onChange={(e) => setEditing({ ...editing, otherDeductions: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Status</label>
              <select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm">
                <option value="Draft">Draft</option>
                <option value="Approved">Approved</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#163b76] text-white text-sm font-medium">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Salary Slip */}
      <Modal isOpen={Boolean(slip)} onClose={() => setSlip(null)} title={`Salary Slip — ${slip?.month || ''}`}>
        {slip && (
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-bold text-base">{slip.userId?.name}</p>
              <p className="text-xs text-slate-500">{slip.userId?.email} • {slip.userId?.department}</p>
              <p className="text-xs text-slate-500">Status: <strong>{slip.status}</strong> • Days Present: {slip.daysPresent}</p>
            </div>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              <div className="flex justify-between px-4 py-2"><span>Base Salary</span><span>{fmt(slip.baseSalary)}</span></div>
              <div className="flex justify-between px-4 py-2"><span>Overtime Pay</span><span>{fmt(slip.overtimePay)}</span></div>
              <div className="flex justify-between px-4 py-2"><span>Bonuses</span><span>{fmt(slip.bonuses)}</span></div>
              <div className="flex justify-between px-4 py-2 text-rose-600"><span>LOP Deduction ({slip.lopDays}d)</span><span>-{fmt(slip.lopDeduction)}</span></div>
              <div className="flex justify-between px-4 py-2 text-rose-600"><span>Other Deductions</span><span>-{fmt(slip.otherDeductions)}</span></div>
              <div className="flex justify-between px-4 py-3 font-bold bg-slate-50"><span>Net Pay</span><span>{fmt(slip.netPay)}</span></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#163b76] text-white text-sm font-medium">
                <Printer className="w-4 h-4" /> Print Slip
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
