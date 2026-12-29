import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  History,
  FolderKanban,
  FileDown,
  Upload,
  Plus,
  Check,
  X,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Mic,
  Square,
  Volume2,
  Loader2,
  Send,
  Eye,
  Edit3,
  AlertCircle,
  Save,
} from 'lucide-react';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import SortableHeader from '../components/SortableHeader';
import { formatDate, toDateInputValue } from '../utils/formatters';

const CATEGORIES = ['Food', 'Utilities', 'Software', 'Travel', 'Salary', 'Hardware', 'Marketing', 'Operations', 'Other'];
const PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank Transfer', 'Company Account', 'Other'];
const STATUS_LIST = ['Draft', 'Pending', 'Approved', 'Rejected', 'Resubmitted'];

function formatINR(amount = 0, currency = 'INR') {
  const num = Number(amount) || 0;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  }
}

function compareValues(a, b, direction = 'asc') {
  const dir = direction === 'asc' ? 1 : -1;
  if (a === b) return 0;
  if (a === null || a === undefined) return 1 * dir;
  if (b === null || b === undefined) return -1 * dir;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * dir;
}

function expenseStatusBadge(status = 'Pending') {
  const s = String(status).toLowerCase();
  if (s === 'approved') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400';
  if (s === 'rejected') return 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400';
  if (s === 'resubmitted') return 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400';
  if (s === 'draft') return 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400';
}

export default function ExpensesPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('Admin');

  const [expenses, setExpenses] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [filterOptions, setFilterOptions] = useState({ employees: [], months: [], projects: [] });
  const [zohoStatus, setZohoStatus] = useState({ configured: false });
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState('');

  // Filters
  const [filters, setFilters] = useState({
    status: '',
    projectId: '',
    employee: '',
    startDate: '',
    endDate: '',
  });

  // Sort states
  const [expSort, setExpSort] = useState({ key: 'expenseDate', direction: 'desc' });
  const [budgetSort, setBudgetSort] = useState({ key: 'projectName', direction: 'asc' });

  // Voice Extraction & Editable Confirmation State
  const [voiceProjectId, setVoiceProjectId] = useState('');
  const [recording, setRecording] = useState(false);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceTextInput, setVoiceTextInput] = useState('');
  const [extractedDraft, setExtractedDraft] = useState(null); // { transcript, items, unclearFields, projectId, paymentMethod, receiptFile }
  const [confirmSaving, setConfirmSaving] = useState(false);

  const mediaRecorderRef = React.useRef(null);
  const audioChunksRef = React.useRef([]);
  const speechTranscriptRef = React.useRef('');
  const speechRecRef = React.useRef(null);
  const timerRef = React.useRef(null);

  // Manual Add / Edit-Resubmit Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualForm, setManualForm] = useState({
    projectId: '',
    category: 'Food',
    description: '',
    amount: '',
    expenseDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'UPI',
    receiptFile: null,
  });

  // Admin Reject & Receipt Preview Modals
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [previewExpense, setPreviewExpense] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.status) params.status = filters.status;
      if (filters.projectId) params.projectId = filters.projectId;
      if (filters.employee) params.employee = filters.employee;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;

      const [expRes, zohoRes] = await Promise.all([
        api.get('/expenses', { params }),
        api.get('/zoho/status').catch(() => ({ data: { configured: false } })),
      ]);

      setExpenses(expRes.data.expenses || []);
      setBudgets(expRes.data.budgets || []);
      setFilterOptions(expRes.data.filters || { employees: [], months: [], projects: [] });
      setZohoStatus(zohoRes.data || { configured: false });

      const projList = expRes.data.filters?.projects || [];
      if (projList.length > 0) {
        if (!manualForm.projectId) {
          setManualForm((prev) => ({ ...prev, projectId: projList[0]._id }));
        }
        if (!voiceProjectId) {
          setVoiceProjectId(projList[0]._id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadData();
    const refresh = () => loadData();
    window.addEventListener('projecthub_data_updated', refresh);
    return () => window.removeEventListener('projecthub_data_updated', refresh);
  }, [loadData]);

  const handleSort = (setter) => (key) => {
    setter((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortedExpenses = useMemo(() => {
    return [...expenses].sort((a, b) => {
      switch (expSort.key) {
        case 'employeeName':
          return compareValues(a.employeeName, b.employeeName, expSort.direction);
        case 'projectName':
          return compareValues(a.projectId?.name || a.projectName, b.projectId?.name || b.projectName, expSort.direction);
        case 'expenseDate':
          return compareValues(
            new Date(a.expenseDate || a.createdAt).getTime(),
            new Date(b.expenseDate || b.createdAt).getTime(),
            expSort.direction
          );
        case 'category':
          return compareValues(a.category, b.category, expSort.direction);
        case 'description':
          return compareValues(a.description, b.description, expSort.direction);
        case 'paymentMethod':
          return compareValues(a.paymentMethod || '', b.paymentMethod || '', expSort.direction);
        case 'amount':
          return compareValues(Number(a.amount) || 0, Number(b.amount) || 0, expSort.direction);
        case 'status':
          return compareValues(a.status, b.status, expSort.direction);
        default:
          return 0;
      }
    });
  }, [expenses, expSort]);

  const sortedBudgets = useMemo(() => {
    return [...budgets].sort((a, b) => {
      switch (budgetSort.key) {
        case 'projectName':
          return compareValues(a.projectName, b.projectName, budgetSort.direction);
        case 'clientName':
          return compareValues(a.clientName, b.clientName, budgetSort.direction);
        case 'totalBudget':
          return compareValues(a.totalBudget, b.totalBudget, budgetSort.direction);
        case 'approvedSpent':
          return compareValues(a.approvedSpent, b.approvedSpent, budgetSort.direction);
        case 'pendingReserved':
          return compareValues(a.pendingReserved, b.pendingReserved, budgetSort.direction);
        case 'rejectedTotal':
          return compareValues(a.rejectedTotal, b.rejectedTotal, budgetSort.direction);
        case 'remainingBudget':
          return compareValues(a.remainingBudget, b.remainingBudget, budgetSort.direction);
        case 'assignedEmployeesText':
          return compareValues(a.assignedEmployeesText, b.assignedEmployeesText, budgetSort.direction);
        default:
          return 0;
      }
    });
  }, [budgets, budgetSort]);

  /* ---------- Voice Extraction (Step 1: Extract without saving) ---------- */
  const extractVoicePayload = async ({ audioBlob = null, transcript = '' }) => {
    setVoiceProcessing(true);
    setStatusMessage('');
    try {
      const fd = new FormData();
      if (transcript.trim()) fd.append('transcript', transcript.trim());
      if (audioBlob) {
        if (audioBlob.size > 15 * 1024 * 1024) {
          setStatusMessage('Audio exceeds the 15 MB limit.');
          setVoiceProcessing(false);
          return;
        }
        fd.append('audio', audioBlob, 'voice-expense.webm');
      }

      const { data } = await api.post('/expenses/voice-extract', fd);
      const ext = data.extracted;
      const todayIso = new Date().toISOString().split('T')[0];

      // Match spoken project name if Gemini detected one, else use selected dropdown project
      const matchedProj = ext.expenses?.[0]?.project
        ? filterOptions.projects.find((p) =>
            p.name.toLowerCase().includes(ext.expenses[0].project.toLowerCase())
          )
        : null;

      setExtractedDraft({
        transcript: ext.transcript,
        unclearFields: ext.unclearFields || [],
        projectId: matchedProj?._id || voiceProjectId || filterOptions.projects[0]?._id || '',
        paymentMethod: ext.expenses?.[0]?.paymentMethod || 'UPI',
        receiptFile: null,
        items: (ext.expenses || []).map((item) => ({
          category: CATEGORIES.includes(item.category) ? item.category : 'Other',
          description: item.description || ext.transcript,
          amount: item.amount || '',
          expenseDate: item.date || todayIso,
        })),
      });
      setVoiceTextInput('');
    } catch (err) {
      setStatusMessage(err.response?.data?.message || 'Could not extract expense details.');
    } finally {
      setVoiceProcessing(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      clearInterval(timerRef.current);
      setRecording(false);
      if (speechRecRef.current) {
        try { speechRecRef.current.stop(); } catch { /* ignore */ }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    setStatusMessage('');
    speechTranscriptRef.current = '';
    audioChunksRef.current = [];
    setRecordSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        await extractVoicePayload({ audioBlob: blob, transcript: speechTranscriptRef.current });
      };

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.lang = 'en-IN';
        rec.continuous = true;
        rec.interimResults = false;
        rec.onresult = (ev) => {
          speechTranscriptRef.current = Array.from(ev.results)
            .map((r) => r[0]?.transcript || '')
            .join(' ');
        };
        try {
          rec.start();
          speechRecRef.current = rec;
        } catch {
          // ignore
        }
      }

      recorder.start();
      setRecording(true);
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setStatusMessage('Microphone access denied or unavailable. Type your expense sentence below.');
    }
  };

  /* ---------- Step 2: Confirm & Save Extracted Voice Expenses ---------- */
  const handleConfirmVoiceSave = async (targetStatus) => {
    if (!extractedDraft) return;
    if (!extractedDraft.projectId) {
      alert('Please select a project before saving.');
      return;
    }
    const invalid = extractedDraft.items.some(
      (i) => !i.description.trim() || !(Number(i.amount) > 0)
    );
    if (invalid) {
      alert('Each extracted item must have a description and amount > 0.');
      return;
    }

    setConfirmSaving(true);
    try {
      const fd = new FormData();
      fd.append('projectId', extractedDraft.projectId);
      fd.append('paymentMethod', extractedDraft.paymentMethod);
      fd.append('inputMethod', 'voice');
      fd.append('originalTranscription', extractedDraft.transcript);
      fd.append('status', targetStatus);
      fd.append('items', JSON.stringify(extractedDraft.items));
      if (extractedDraft.receiptFile) {
        fd.append('receipt', extractedDraft.receiptFile);
      }

      const { data } = await api.post('/expenses', fd);
      setStatusMessage(data.message);
      setExtractedDraft(null);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save confirmed expenses.');
    } finally {
      setConfirmSaving(false);
    }
  };

  /* ---------- Manual Add / Edit & Resubmit ---------- */
  const openManualAdd = () => {
    setEditingExpense(null);
    setManualForm({
      projectId: filterOptions.projects[0]?._id || '',
      category: 'Food',
      description: '',
      amount: '',
      expenseDate: new Date().toISOString().split('T')[0],
      paymentMethod: 'UPI',
      receiptFile: null,
    });
    setManualOpen(true);
  };

  const openEditResubmit = (exp) => {
    setEditingExpense(exp);
    setManualForm({
      projectId: exp.projectId?._id || exp.projectId || '',
      category: exp.category || 'Other',
      description: exp.description || '',
      amount: exp.amount || '',
      expenseDate: toDateInputValue(exp.expenseDate || exp.createdAt),
      paymentMethod: exp.paymentMethod || 'UPI',
      receiptFile: null,
    });
    setManualOpen(true);
  };

  const handleSaveManual = async (targetAction) => {
    if (!manualForm.projectId || !manualForm.description.trim() || !(Number(manualForm.amount) > 0)) {
      alert('Project, description, and valid amount > 0 are required.');
      return;
    }
    setManualSaving(true);
    try {
      const fd = new FormData();
      fd.append('projectId', manualForm.projectId);
      fd.append('category', manualForm.category);
      fd.append('description', manualForm.description.trim());
      fd.append('amount', manualForm.amount);
      fd.append('expenseDate', manualForm.expenseDate);
      fd.append('paymentMethod', manualForm.paymentMethod);
      if (manualForm.receiptFile) fd.append('receipt', manualForm.receiptFile);

      if (editingExpense) {
        fd.append('action', targetAction); // 'resubmit' | 'submit' | 'draft'
        await api.put(`/expenses/${editingExpense._id}`, fd);
        setStatusMessage(
          targetAction === 'resubmit'
            ? 'Expense resubmitted to Admin for approval.'
            : 'Expense updated.'
        );
      } else {
        fd.append('inputMethod', 'manual');
        fd.append('status', targetAction === 'draft' ? 'Draft' : 'Pending');
        const { data } = await api.post('/expenses', fd);
        setStatusMessage(data.message);
      }

      setManualOpen(false);
      setEditingExpense(null);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save expense.');
    } finally {
      setManualSaving(false);
    }
  };

  /* ---------- Admin Approve / Reject ---------- */
  const handleApprove = async (id) => {
    try {
      await api.put(`/expenses/${id}/status`, { status: 'Approved' });
      setStatusMessage('Expense approved.');
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Approval failed.');
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectionReason.trim() || !rejectTarget) {
      alert('Rejection reason is mandatory.');
      return;
    }
    try {
      await api.put(`/expenses/${rejectTarget._id}/status`, {
        status: 'Rejected',
        rejectionReason: rejectionReason.trim(),
      });
      setRejectTarget(null);
      setRejectionReason('');
      setStatusMessage('Expense rejected with reason.');
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Rejection failed.');
    }
  };

  const handleDeleteExpense = async (id) => {
    if (!window.confirm('Delete this expense entry?')) return;
    try {
      await api.delete(`/expenses/${id}`);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Delete failed.');
    }
  };

  const exportExpensesExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      sortedExpenses.map((e, idx) => ({
        'S. NO.': idx + 1,
        DEVELOPER: e.employeeName,
        PROJECT: e.projectId?.name || e.projectName,
        DATE: formatDate(e.expenseDate),
        CATEGORY: e.category,
        DESCRIPTION: e.description,
        PAYMENT: e.paymentMethod || 'UPI',
        INPUT: e.inputMethod || 'manual',
        AMOUNT: e.amount,
        STATUS: e.status,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Expenses');
    XLSX.writeFile(wb, `projecthub-expenses-${Date.now()}.xlsx`);
  };

  const exportBudgetsExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      sortedBudgets.map((b, idx) => ({
        'S. NO.': idx + 1,
        'PROJECT NAME': b.projectName,
        CLIENT: b.clientName,
        'TOTAL BUDGET': b.totalBudget,
        'APPROVED SPENT': b.approvedSpent,
        'PENDING RESERVED': b.pendingReserved,
        REJECTED: b.rejectedTotal,
        'REMAINING BUDGET': b.remainingBudget,
        'ASSIGNED EMPLOYEES': b.assignedEmployeesText,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ProjectBudgets');
    XLSX.writeFile(wb, `projecthub-budgets-${Date.now()}.xlsx`);
  };

  const handleImportSpreadsheet = async (e, endpoint) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage('');
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const { data } = await api.post(endpoint, { rows });
      setStatusMessage(data.message || 'Import complete.');
      await loadData();
    } catch (err) {
      setStatusMessage(err.response?.data?.message || 'Import failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleZohoSync = async () => {
    setStatusMessage('');
    try {
      const { data } = await api.post('/zoho/sync');
      setStatusMessage(data.message);
      await loadData();
    } catch (err) {
      setStatusMessage(err.response?.data?.message || 'Zoho Books sync unavailable.');
    }
  };

  const extractedTotal = (extractedDraft?.items || []).reduce(
    (s, it) => s + (Number(it.amount) || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isAdmin ? 'Expense Approvals, Budgets & Zoho Books' : 'My Expenses & Voice Tracker'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? 'Review developer expense submissions, preview receipts, approve/reject with reasons, and sync Zoho Books.'
              : 'Record expenses via Gemini voice or manual entry, upload receipts, and submit to Admin for approval.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={openManualAdd} className="btn-primary text-xs">
            <Plus className="w-4 h-4" />
            Add Expense Manually
          </button>

          {isAdmin && (
            <>
              <label className="btn-secondary text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Import Expenses
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={(e) => handleImportSpreadsheet(e, '/expenses/import')}
                  className="hidden"
                />
              </label>

              <label className="btn-secondary text-xs cursor-pointer">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Import Zoho Books
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={(e) => handleImportSpreadsheet(e, '/zoho/import')}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleZohoSync}
                className="btn-secondary text-xs"
                title={zohoStatus.configured ? 'Sync Zoho Books API' : 'Configure ZOHO_* keys in server/.env'}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Zoho API
              </button>
            </>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200">
          {statusMessage}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading expenses and project budgets..." />
      ) : (
        <>
          {/* Assigned Projects */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-slate-700 dark:text-indigo-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Assigned Projects ({sortedBudgets.length})
              </h2>
            </div>

            {sortedBudgets.length === 0 ? (
              <p className="text-xs text-slate-500">No projects assigned to you yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sortedBudgets.map((b) => (
                  <Link
                    key={b._id}
                    to={`/projects/${b._id}`}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 hover:border-slate-400 dark:hover:border-indigo-500 transition-colors"
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {b.projectName} {b.clientName !== '—' ? `(${b.clientName})` : ''}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Budget: {formatINR(b.totalBudget, b.currency)} • Remaining:{' '}
                      <span className={b.isOverBudget ? 'text-rose-600 font-semibold' : 'text-slate-700 dark:text-slate-300 font-medium'}>
                        {formatINR(b.remainingBudget, b.currency)}
                      </span>
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Voice Expense Submission (Tamil / Tanglish / English) */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-slate-700 dark:text-indigo-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Voice Expense Submission (Tamil / Tanglish / English)
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Default Project
                  </label>
                  <select
                    value={voiceProjectId}
                    onChange={(e) => setVoiceProjectId(e.target.value)}
                    className="input-field"
                  >
                    {sortedBudgets.length === 0 && <option value="">No assigned projects</option>}
                    {sortedBudgets.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.projectName} {b.clientName !== '—' ? `(${b.clientName})` : ''} — Remaining {formatINR(b.remainingBudget, b.currency)}
                      </option>
                    ))}
                  </select>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (voiceTextInput.trim()) {
                      extractVoicePayload({ transcript: voiceTextInput });
                    }
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={voiceTextInput}
                    onChange={(e) => setVoiceTextInput(e.target.value)}
                    placeholder='Type or speak: "I spent 500 rupees for travel and 200 for food"'
                    className="input-field flex-1 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={voiceProcessing || !voiceTextInput.trim()}
                    className="btn-secondary text-xs px-3"
                    title="Extract with AI"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Record Audio (max 15 MB)
                </label>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/60 p-5 flex flex-col items-center justify-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-4 rounded-full bg-emerald-500/30 ${recording ? 'animate-pulse bg-rose-500/60' : ''}`} />
                    <span className={`w-1.5 h-7 rounded-full bg-emerald-500/40 ${recording ? 'animate-pulse bg-rose-500/70' : ''}`} />
                    <button
                      type="button"
                      onClick={toggleVoiceRecording}
                      disabled={voiceProcessing}
                      className={`relative w-14 h-14 rounded-full flex items-center justify-center text-white shadow-md transition-all disabled:opacity-50 ${
                        recording
                          ? 'bg-rose-600 hover:bg-rose-500 ring-4 ring-rose-500/25 animate-pulse'
                          : 'bg-emerald-600 hover:bg-emerald-500'
                      }`}
                      title={recording ? 'Stop recording & extract' : 'Tap mic to record'}
                    >
                      {voiceProcessing ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : recording ? (
                        <Square className="w-5 h-5 fill-white" />
                      ) : (
                        <Mic className="w-6 h-6" />
                      )}
                      {!recording && (
                        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shadow-sm">
                          <Volume2 className="w-3 h-3" />
                        </span>
                      )}
                    </button>
                    <span className={`w-1.5 h-7 rounded-full bg-emerald-500/40 ${recording ? 'animate-pulse bg-rose-500/70' : ''}`} />
                    <span className={`w-1.5 h-4 rounded-full bg-emerald-500/30 ${recording ? 'animate-pulse bg-rose-500/60' : ''}`} />
                  </div>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {voiceProcessing
                      ? 'Gemini is extracting expense details...'
                      : recording
                      ? `Recording (${recordSeconds}s) — Tap to stop & review`
                      : 'Tap mic to record'}
                  </p>
                </div>
              </div>
            </div>

            {/* Editable AI Extraction Confirmation Panel (Saved only after Developer confirms!) */}
            {extractedDraft && (
              <div className="p-4 rounded-xl border-2 border-indigo-500/40 bg-indigo-50/40 dark:bg-indigo-500/5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Review & Confirm Extracted Expenses
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Original Speech: &ldquo;{extractedDraft.transcript}&rdquo;
                    </p>
                  </div>
                  <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                    Total: {formatINR(extractedTotal)}
                  </span>
                </div>

                {extractedDraft.unclearFields?.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      Please confirm unclear/missing details: <strong>{extractedDraft.unclearFields.join(', ')}</strong>
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Project *</label>
                    <select
                      value={extractedDraft.projectId}
                      onChange={(e) =>
                        setExtractedDraft({ ...extractedDraft, projectId: e.target.value })
                      }
                      className="input-field"
                    >
                      {filterOptions.projects.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Payment Method</label>
                    <select
                      value={extractedDraft.paymentMethod}
                      onChange={(e) =>
                        setExtractedDraft({ ...extractedDraft, paymentMethod: e.target.value })
                      }
                      className="input-field"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Upload Bill / Receipt (Optional)</label>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) =>
                        setExtractedDraft({ ...extractedDraft, receiptFile: e.target.files?.[0] || null })
                      }
                      className="block w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-slate-900 file:text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  {extractedDraft.items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={item.category}
                        onChange={(e) =>
                          setExtractedDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((x, i) =>
                              i === idx ? { ...x, category: e.target.value } : x
                            ),
                          }))
                        }
                        className="input-field col-span-6 sm:col-span-3 text-xs"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          setExtractedDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((x, i) =>
                              i === idx ? { ...x, description: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Description"
                        className="input-field col-span-6 sm:col-span-4 text-xs"
                      />
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={item.amount}
                        onChange={(e) =>
                          setExtractedDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((x, i) =>
                              i === idx ? { ...x, amount: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Amount"
                        className="input-field col-span-5 sm:col-span-2 text-xs"
                      />
                      <input
                        type="date"
                        value={item.expenseDate}
                        onChange={(e) =>
                          setExtractedDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((x, i) =>
                              i === idx ? { ...x, expenseDate: e.target.value } : x
                            ),
                          }))
                        }
                        className="input-field col-span-6 sm:col-span-2 text-xs"
                      />
                      <div className="col-span-1 text-right">
                        {extractedDraft.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExtractedDraft((prev) => ({
                                ...prev,
                                items: prev.items.filter((_, i) => i !== idx),
                              }))
                            }
                            className="p-1 text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setExtractedDraft(null)}
                    className="btn-secondary text-xs"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={confirmSaving}
                    onClick={() => handleConfirmVoiceSave('Draft')}
                    className="btn-secondary text-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={confirmSaving}
                    onClick={() => handleConfirmVoiceSave('Pending')}
                    className="btn-primary text-xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {confirmSaving ? 'Submitting...' : 'Confirm & Submit to Admin'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Project Budgets & Employee Assignments */}
          <div className="card-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-slate-700 dark:text-indigo-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Project Budgets & Employee Assignments ({sortedBudgets.length})
                </h2>
              </div>
              <button type="button" onClick={exportBudgetsExcel} className="btn-secondary text-xs py-1.5 px-3">
                <FileDown className="w-3.5 h-3.5" />
                Export Excel
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-medium uppercase tracking-wider text-[11px]">S. No.</th>
                    <SortableHeader label="Project Name" sortKey="projectName" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Client" sortKey="clientName" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Total Budget" sortKey="totalBudget" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Approved Spent" sortKey="approvedSpent" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Pending Reserved" sortKey="pendingReserved" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Rejected" sortKey="rejectedTotal" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Remaining Budget" sortKey="remainingBudget" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                    <SortableHeader label="Assigned Employees" sortKey="assignedEmployeesText" sortConfig={budgetSort} onSort={handleSort(setBudgetSort)} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {sortedBudgets.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-8 text-center text-slate-500">
                        No projects assigned yet.
                      </td>
                    </tr>
                  ) : (
                    sortedBudgets.map((b, idx) => (
                      <tr key={b._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <Link to={`/projects/${b._id}`} className="font-bold text-slate-900 dark:text-white hover:text-indigo-600">
                            {b.projectName}
                          </Link>
                          <div className="text-[10px] text-slate-500 uppercase">
                            {b.clientName !== '—' ? b.clientName : b.projectId}
                            {b.quotationSource === 'Zoho Books' && ' • Zoho Books'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{b.clientName}</td>
                        <td className="px-4 py-3 font-medium">{formatINR(b.totalBudget, b.currency)}</td>
                        <td className="px-4 py-3 font-medium">{formatINR(b.approvedSpent, b.currency)}</td>
                        <td className="px-4 py-3 font-medium text-amber-600 dark:text-amber-400">
                          {formatINR(b.pendingReserved, b.currency)}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{formatINR(b.rejectedTotal, b.currency)}</td>
                        <td className="px-4 py-3">
                          <span className={`font-bold ${b.isOverBudget ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {formatINR(b.remainingBudget, b.currency)}
                          </span>
                          {b.isOverBudget && (
                            <span className="block text-[10px] font-bold text-rose-600 uppercase">OVER BUDGET</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-[200px]">
                          {b.assignedEmployeesText}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* All Expenses & Approval History / My Expense Records */}
          <div className="card-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-700 dark:text-indigo-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isAdmin ? 'Expense Approvals & History' : 'My Expense Records'} ({sortedExpenses.length})
                  </h2>
                </div>
                <button type="button" onClick={exportExpensesExcel} className="btn-secondary text-xs py-1.5 px-3">
                  <FileDown className="w-3.5 h-3.5" />
                  Export Excel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Status</label>
                  <select
                    value={filters.status}
                    onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                    className="input-field"
                  >
                    <option value="">All Statuses</option>
                    {STATUS_LIST.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Project</label>
                  <select
                    value={filters.projectId}
                    onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">All Projects</option>
                    {filterOptions.projects.map((p) => (
                      <option key={p._id} value={p._id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                {isAdmin && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Developer</label>
                    <select
                      value={filters.employee}
                      onChange={(e) => setFilters({ ...filters, employee: e.target.value })}
                      className="input-field"
                    >
                      <option value="">All Developers</option>
                      {filterOptions.employees.map((emp) => (
                        <option key={emp} value={emp}>{emp}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">From Date</label>
                  <input
                    type="date"
                    value={filters.startDate}
                    onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">To Date</label>
                  <input
                    type="date"
                    value={filters.endDate}
                    onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-medium uppercase tracking-wider text-[11px]">S. No.</th>
                    <SortableHeader label="Developer" sortKey="employeeName" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Project" sortKey="projectName" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Date" sortKey="expenseDate" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Category" sortKey="category" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Description" sortKey="description" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Payment" sortKey="paymentMethod" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Amount" sortKey="amount" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <SortableHeader label="Status" sortKey="status" sortConfig={expSort} onSort={handleSort(setExpSort)} />
                    <th className="px-4 py-3 text-right uppercase tracking-wider text-[11px] font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {sortedExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-8 text-center text-slate-500">
                        No expenses found.
                      </td>
                    </tr>
                  ) : (
                    sortedExpenses.map((exp, idx) => (
                      <tr key={exp._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                        <td className="px-4 py-3 font-medium">{exp.employeeName}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                          {exp.projectId?.name || exp.projectName}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                          {formatDate(exp.expenseDate)}
                        </td>
                        <td className="px-4 py-3">{exp.category}</td>
                        <td className="px-4 py-3 max-w-[220px]">
                          <p className="text-slate-800 dark:text-slate-200 font-medium">{exp.description}</p>
                          {exp.inputMethod === 'voice' && exp.originalTranscription && (
                            <p className="text-[10px] text-slate-500 italic truncate" title={exp.originalTranscription}>
                              Voice: &ldquo;{exp.originalTranscription}&rdquo;
                            </p>
                          )}
                          {exp.status === 'Rejected' && exp.rejectionReason && (
                            <p className="text-[10px] text-rose-600 mt-0.5">
                              Reason: {exp.rejectionReason}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{exp.paymentMethod || 'UPI'}</td>
                        <td className="px-4 py-3 font-semibold">{formatINR(exp.amount, exp.currency)}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${expenseStatusBadge(exp.status)}`}>
                            {exp.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {exp.receiptUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewExpense(exp)}
                                className="p-1.5 rounded text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                                title="Preview Receipt"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {['Draft', 'Rejected'].includes(exp.status) && (
                              <button
                                type="button"
                                onClick={() => openEditResubmit(exp)}
                                className="p-1.5 rounded text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title={exp.status === 'Rejected' ? 'Edit & Resubmit' : 'Edit Draft'}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && ['Pending', 'Resubmitted'].includes(exp.status) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleApprove(exp._id)}
                                  className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                                  title="Approve Expense"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectTarget(exp);
                                    setRejectionReason('');
                                  }}
                                  className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                                  title="Reject Expense"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {(isAdmin || exp.status === 'Draft') && exp.status !== 'Approved' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(exp._id)}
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
          </div>
        </>
      )}

      {/* Manual Add / Edit-Resubmit Expense Modal */}
      <Modal
        isOpen={manualOpen}
        onClose={() => setManualOpen(false)}
        title={
          editingExpense
            ? editingExpense.status === 'Rejected'
              ? 'Edit & Resubmit Rejected Expense'
              : 'Edit Draft Expense'
            : 'Add Expense Manually'
        }
      >
        <div className="space-y-4">
          {editingExpense?.rejectionReason && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
              <strong>Admin Rejection Reason:</strong> {editingExpense.rejectionReason}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Project *</label>
              <select
                value={manualForm.projectId}
                onChange={(e) => setManualForm({ ...manualForm, projectId: e.target.value })}
                className="input-field"
              >
                <option value="">Select Project</option>
                {filterOptions.projects.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category *</label>
              <select
                value={manualForm.category}
                onChange={(e) => setManualForm({ ...manualForm, category: e.target.value })}
                className="input-field"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={manualForm.amount}
                onChange={(e) => setManualForm({ ...manualForm, amount: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date *</label>
              <input
                type="date"
                required
                value={manualForm.expenseDate}
                onChange={(e) => setManualForm({ ...manualForm, expenseDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Payment Method</label>
              <select
                value={manualForm.paymentMethod}
                onChange={(e) => setManualForm({ ...manualForm, paymentMethod: e.target.value })}
                className="input-field"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>{pm}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Upload Bill / Receipt</label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setManualForm({ ...manualForm, receiptFile: e.target.files?.[0] || null })}
                className="block w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-slate-900 file:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Description *</label>
              <input
                type="text"
                required
                value={manualForm.description}
                onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
                placeholder="e.g. Client travel cab fare"
                className="input-field"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setManualOpen(false)} className="btn-secondary">
              Cancel
            </button>
            {(!editingExpense || editingExpense.status === 'Draft') && (
              <button
                type="button"
                disabled={manualSaving}
                onClick={() => handleSaveManual('draft')}
                className="btn-secondary"
              >
                Save Draft
              </button>
            )}
            <button
              type="button"
              disabled={manualSaving}
              onClick={() =>
                handleSaveManual(editingExpense?.status === 'Rejected' ? 'resubmit' : 'submit')
              }
              className="btn-primary"
            >
              <Send className="w-3.5 h-3.5" />
              {manualSaving
                ? 'Saving...'
                : editingExpense?.status === 'Rejected'
                ? 'Resubmit to Admin'
                : 'Submit for Approval'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Admin Mandatory Rejection Reason Modal */}
      <Modal
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Expense Submission"
      >
        <form onSubmit={handleConfirmReject} className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Rejecting <strong>{rejectTarget?.description}</strong> ({formatINR(rejectTarget?.amount)}) from{' '}
            <strong>{rejectTarget?.employeeName}</strong>. A rejection reason is required so the developer can fix and resubmit.
          </p>
          <div>
            <label className="block text-xs font-medium mb-1">Rejection Reason *</label>
            <textarea
              rows={3}
              required
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Receipt image is missing or amount exceeds travel limit..."
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary bg-rose-600 hover:bg-rose-500">
              Confirm Rejection
            </button>
          </div>
        </form>
      </Modal>

      {/* Receipt Preview Modal */}
      <Modal
        isOpen={Boolean(previewExpense)}
        onClose={() => setPreviewExpense(null)}
        title={`Receipt: ${previewExpense?.receiptOriginalName || previewExpense?.description || ''}`}
        maxWidth="max-w-3xl"
      >
        {previewExpense && (
          <div className="space-y-3">
            <div className="h-[65vh] w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 flex items-center justify-center">
              {String(previewExpense.receiptOriginalName || '').toLowerCase().endsWith('.pdf') ? (
                <iframe
                  title="Receipt PDF"
                  src={buildAuthorizedDownloadUrl(`/expenses/${previewExpense._id}/receipt?inline=true`)}
                  className="w-full h-full bg-white"
                />
              ) : (
                <img
                  src={buildAuthorizedDownloadUrl(`/expenses/${previewExpense._id}/receipt?inline=true`)}
                  alt="Expense Receipt"
                  className="max-h-full max-w-full object-contain"
                />
              )}
            </div>
            <div className="flex justify-end">
              <a
                href={buildAuthorizedDownloadUrl(`/expenses/${previewExpense._id}/receipt`)}
                className="btn-secondary text-xs"
              >
                <FileDown className="w-3.5 h-3.5" />
                Download Receipt
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
