import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  X,
  Send,
  Trash2,
  FileDown,
  Upload,
  Eye,
  Edit3,
  Search,
  Download,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import SortableHeader from '../components/SortableHeader';
import { formatDate, formatCurrency, toDateInputValue } from '../utils/formatters';

function quoteBadge(status = 'Draft') {
  switch (status) {
    case 'Approved':
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400';
    case 'Pending Approval':
      return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400';
    case 'Rejected':
      return 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
}

export default function QuotationsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('Admin');

  const [quotations, setQuotations] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    projectId: '',
    status: '',
    startDate: '',
    endDate: '',
  });
  const [sortConfig, setSortConfig] = useState({ key: 'uploadedAt', direction: 'desc' });

  const [viewTarget, setViewTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const loadQuotations = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.search.trim()) params.search = filters.search.trim();
      if (filters.projectId) params.projectId = filters.projectId;
      if (filters.status) params.status = filters.status;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;

      const [qRes, pRes] = await Promise.all([
        api.get('/quotations', { params }),
        api.get('/projects').catch(() => ({ data: { projects: [] } })),
      ]);
      setQuotations(qRes.data.quotations || []);
      setProjects(pRes.data.projects || []);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadQuotations();
  }, [loadQuotations]);

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortedQuotations = useMemo(() => {
    return [...quotations].sort((a, b) => {
      const dir = sortConfig.direction === 'asc' ? 1 : -1;
      let va;
      let vb;
      switch (sortConfig.key) {
        case 'quotationNumber':
          va = a.quotationNumber;
          vb = b.quotationNumber;
          break;
        case 'clientName':
          va = a.clientName || '';
          vb = b.clientName || '';
          break;
        case 'projectName':
          va = a.projectId?.name || a.projectName || '';
          vb = b.projectId?.name || b.projectName || '';
          break;
        case 'totalAmount':
          va = Number(a.totalAmount) || 0;
          vb = Number(b.totalAmount) || 0;
          break;
        case 'status':
          va = a.status;
          vb = b.status;
          break;
        case 'uploadedAt':
          va = new Date(a.uploadedAt || a.createdAt).getTime();
          vb = new Date(b.uploadedAt || b.createdAt).getTime();
          break;
        default:
          va = new Date(a.createdAt).getTime();
          vb = new Date(b.createdAt).getTime();
      }
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [quotations, sortConfig]);

  const openEditModal = (q) => {
    setEditTarget(q);
    setEditForm({
      quotationNumber: q.quotationNumber || '',
      clientName: q.clientName || '',
      projectId: q.projectId?._id || '',
      quotationDate: toDateInputValue(q.quotationDate),
      validUntil: toDateInputValue(q.validUntil),
      description: q.items?.[0]?.description || '',
      quantity: q.items?.[0]?.quantity || 1,
      unitPrice: q.items?.[0]?.unitPrice || 0,
      subTotal: q.subTotal || 0,
      taxAmount: q.taxAmount || 0,
      discount: q.discount || 0,
      totalAmount: q.totalAmount || 0,
      currency: q.currency || 'INR',
      status: q.status || 'Approved',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await api.put(`/quotations/${editTarget._id}`, editForm);
      setEditTarget(null);
      await loadQuotations();
    } catch (err) {
      alert(err.response?.data?.message || 'Update failed.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (id, status) => {
    try {
      await api.put(`/quotations/${id}/status`, { status });
      await loadQuotations();
    } catch (err) {
      alert(err.response?.data?.message || 'Action failed.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this quotation and its PDF?')) return;
    try {
      await api.delete(`/quotations/${id}`);
      await loadQuotations();
    } catch (err) {
      alert(err.response?.data?.message || 'Delete failed.');
    }
  };

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      sortedQuotations.map((q, idx) => ({
        'S. No.': idx + 1,
        'Quotation #': q.quotationNumber,
        Client: q.clientName,
        Project: q.projectId?.name || q.projectName || 'Standalone',
        Subtotal: q.subTotal,
        GST_Tax: q.taxAmount,
        Discount: q.discount || 0,
        Total: q.totalAmount,
        Currency: q.currency,
        'Upload Date': formatDate(q.uploadedAt || q.createdAt),
        Status: q.status,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Quotations');
    XLSX.writeFile(wb, `projecthub-quotations-${Date.now()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quotations</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage uploaded quotation PDFs, extracted financial amounts, and Admin approvals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={exportExcel} className="btn-secondary text-xs">
            <FileDown className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <Link to="/quotations/new" className="btn-primary text-xs">
            <Upload className="w-4 h-4" />
            Upload Quotation PDF
          </Link>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="card-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search client or QT #..."
            className="input-field pl-9"
          />
        </div>

        <select
          value={filters.projectId}
          onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}
          className="input-field"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="input-field"
        >
          <option value="">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Pending Approval">Pending Approval</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>

        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
          className="input-field"
          title="From Upload Date"
        />

        <input
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
          className="input-field"
          title="To Upload Date"
        />
      </div>

      {loading ? (
        <LoadingSpinner label="Loading quotations..." />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-medium uppercase tracking-wider text-[11px]">S. No.</th>
                <SortableHeader label="Quotation #" sortKey="quotationNumber" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Client Name" sortKey="clientName" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Project" sortKey="projectName" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Total Amount" sortKey="totalAmount" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Upload Date" sortKey="uploadedAt" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-right uppercase tracking-wider text-[11px] font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedQuotations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                    No quotations found.
                  </td>
                </tr>
              ) : (
                sortedQuotations.map((q, idx) => (
                  <tr key={q._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{q.quotationNumber}</td>
                    <td className="px-4 py-3 font-medium">{q.clientName || 'Not Found'}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {q.projectId?.name || q.projectName || 'Standalone'}
                    </td>
                    <td className="px-4 py-3 font-bold">{formatCurrency(q.totalAmount, q.currency)}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(q.uploadedAt || q.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${quoteBadge(q.status)}`}>
                        {q.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewTarget(q)}
                          className="p-1.5 rounded text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                          title="View Details & PDF"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {q.fileUrl && (
                          <a
                            href={buildAuthorizedDownloadUrl(`/quotations/${q._id}/file`)}
                            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Download PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openEditModal(q)}
                            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit Quotation"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isAdmin && q.status === 'Pending Approval' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(q._id, 'Approved')}
                              className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                              title="Approve"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(q._id, 'Rejected')}
                              className="p-1.5 rounded text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10"
                              title="Reject"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {q.status === 'Draft' && isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(q._id, 'Pending Approval')}
                            className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                            title="Send for Approval"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDelete(q._id)}
                            className="p-1.5 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* View Details & Inline PDF Modal */}
      <Modal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={`Quotation ${viewTarget?.quotationNumber || ''}`}
        maxWidth="max-w-4xl"
      >
        {viewTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-slate-500 block">Client</span>
                <strong>{viewTarget.clientName || 'Not Found'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Subtotal</span>
                <strong>{formatCurrency(viewTarget.subTotal, viewTarget.currency)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">GST / Tax</span>
                <strong>{formatCurrency(viewTarget.taxAmount, viewTarget.currency)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Total Amount</span>
                <strong>{formatCurrency(viewTarget.totalAmount, viewTarget.currency)}</strong>
              </div>
            </div>
            {viewTarget.fileUrl && (
              <iframe
                title="Quotation PDF"
                src={buildAuthorizedDownloadUrl(`/quotations/${viewTarget._id}/file?inline=true`)}
                className="w-full h-[60vh] rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
              />
            )}
          </div>
        )}
      </Modal>

      {/* Admin Edit Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Quotation: ${editTarget?.quotationNumber || ''}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Quotation Number</label>
              <input
                type="text"
                required
                value={editForm.quotationNumber || ''}
                onChange={(e) => setEditForm({ ...editForm, quotationNumber: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Client Name</label>
              <input
                type="text"
                required
                value={editForm.clientName || ''}
                onChange={(e) => setEditForm({ ...editForm, clientName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subtotal</label>
              <input
                type="number"
                step="0.01"
                value={editForm.subTotal ?? 0}
                onChange={(e) => setEditForm({ ...editForm, subTotal: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">GST / Tax Amount</label>
              <input
                type="number"
                step="0.01"
                value={editForm.taxAmount ?? 0}
                onChange={(e) => setEditForm({ ...editForm, taxAmount: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Discount</label>
              <input
                type="number"
                step="0.01"
                value={editForm.discount ?? 0}
                onChange={(e) => setEditForm({ ...editForm, discount: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Final Total Amount</label>
              <input
                type="number"
                step="0.01"
                value={editForm.totalAmount ?? 0}
                onChange={(e) => setEditForm({ ...editForm, totalAmount: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={editForm.status || 'Approved'}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="input-field"
              >
                <option value="Draft">Draft</option>
                <option value="Pending Approval">Pending Approval</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Project</label>
              <select
                value={editForm.projectId || ''}
                onChange={(e) => setEditForm({ ...editForm, projectId: e.target.value })}
                className="input-field"
              >
                <option value="">Standalone</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setEditTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={savingEdit} className="btn-primary">
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
