import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Upload,
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  AlertTriangle,
  Eye,
  Download,
  Save,
} from 'lucide-react';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatFileSize, formatCurrency } from '../utils/formatters';

export default function CreateQuotationPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('Admin');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedProjectId = searchParams.get('projectId') || '';

  const [projects, setProjects] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [tempMeta, setTempMeta] = useState(null); // { tempFileName, originalName, fileSize, fileHash, duplicateQuotation }
  const [showPreview, setShowPreview] = useState(true);

  const [form, setForm] = useState({
    projectId: preselectedProjectId,
    quotationNumber: '',
    clientName: '',
    quotationDate: '',
    validUntil: '',
    projectName: '',
    description: '',
    quantity: '',
    unitPrice: '',
    subTotal: '',
    taxAmount: '',
    discount: '',
    totalAmount: '',
    currency: 'INR',
    extractionStatus: 'Not Extracted',
    uncertainFields: [],
    notes: '',
  });

  useEffect(() => {
    api
      .get('/projects')
      .then((res) => {
        const list = res.data.projects || [];
        setProjects(list);
        if (preselectedProjectId) {
          setForm((prev) => ({ ...prev, projectId: preselectedProjectId }));
        }
      })
      .catch(() => {});
  }, [preselectedProjectId]);

  const handlePdfSelect = async (file) => {
    if (!file) return;
    setError('');
    setSuccessMsg('');

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setError('Invalid file type. Only PDF (.pdf) quotation files are allowed.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('PDF exceeds the 25 MB maximum file size.');
      return;
    }

    setSelectedFile(file);
    setUploadProgress(0);
    setExtracting(true);
    setTempMeta(null);

    try {
      const fd = new FormData();
      fd.append('file', file);

      const { data } = await api.post('/quotations/extract-pdf', fd, {
        timeout: 60000,
        onUploadProgress: (ev) => {
          if (ev.total) {
            setUploadProgress(Math.round((ev.loaded * 100) / ev.total));
          }
        },
      });

      const ext = data.extracted || {};
      const matchedProject = ext.projectName
        ? projects.find((p) => p.name.toLowerCase().includes(ext.projectName.toLowerCase()))
        : null;

      setTempMeta({
        tempFileName: data.tempFileName,
        originalName: data.originalName,
        fileSize: data.fileSize,
        fileHash: data.fileHash,
        duplicateQuotation: data.duplicateQuotation,
      });

      setForm((prev) => ({
        ...prev,
        projectId: prev.projectId || matchedProject?._id || '',
        quotationNumber: ext.quotationNumber || '',
        clientName: ext.clientName || '',
        quotationDate: ext.quotationDate || '',
        validUntil: ext.expiryDate || '',
        projectName: ext.projectName || '',
        description: ext.description || '',
        quantity: ext.quantity !== null && ext.quantity !== undefined ? String(ext.quantity) : '',
        unitPrice: ext.unitPrice !== null && ext.unitPrice !== undefined ? String(ext.unitPrice) : '',
        subTotal: ext.subTotal !== null && ext.subTotal !== undefined ? String(ext.subTotal) : '',
        taxAmount: ext.taxAmount !== null && ext.taxAmount !== undefined ? String(ext.taxAmount) : '',
        discount: ext.discount !== null && ext.discount !== undefined ? String(ext.discount) : '',
        totalAmount: ext.totalAmount !== null && ext.totalAmount !== undefined ? String(ext.totalAmount) : '',
        currency: ext.currency || 'INR',
        extractionStatus: ext.extractionStatus || 'Needs Review',
        uncertainFields: ext.uncertainFields || [],
      }));

      setSuccessMsg(
        `Extracted via ${ext.extractionMethod || 'Text'} (${ext.extractionStatus}). Please review the editable table below and confirm before saving.`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to extract quotation PDF.');
    } finally {
      setExtracting(false);
    }
  };

  const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v) || 0);
  const hasSubtotalAndTotal = form.subTotal !== '' && form.totalAmount !== '';
  const computedExpectedTotal =
    Math.round((num(form.subTotal) + num(form.taxAmount) - num(form.discount)) * 100) / 100;
  const totalMismatch =
    hasSubtotalAndTotal && Math.abs(computedExpectedTotal - num(form.totalAmount)) > 1;

  const isUncertain = (field) => (form.uncertainFields || []).includes(field);

  const handleConfirmSave = async (targetStatus = 'Approved') => {
    setError('');
    if (!tempMeta?.tempFileName) {
      setError('Please upload a quotation PDF first.');
      return;
    }
    if (tempMeta?.duplicateQuotation) {
      setError(
        `Duplicate PDF blocked: this file is already saved as ${tempMeta.duplicateQuotation.quotationNumber}.`
      );
      return;
    }
    if (!form.clientName.trim()) {
      setError('Client / Company Name is required before saving.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/quotations', {
        projectId: form.projectId || null,
        quotationNumber: form.quotationNumber.trim() || undefined,
        clientName: form.clientName.trim(),
        quotationDate: form.quotationDate || null,
        validUntil: form.validUntil || null,
        projectName: form.projectName.trim(),
        description: form.description.trim(),
        quantity: num(form.quantity) || 1,
        unitPrice: num(form.unitPrice),
        subTotal: num(form.subTotal),
        taxAmount: num(form.taxAmount),
        discount: num(form.discount),
        totalAmount: num(form.totalAmount) || computedExpectedTotal,
        currency: form.currency,
        extractionStatus: form.extractionStatus,
        uncertainFields: form.uncertainFields,
        notes: form.notes,
        status: targetStatus,
        tempFileName: tempMeta.tempFileName,
        originalName: tempMeta.originalName,
        fileHash: tempMeta.fileHash,
        fileSize: tempMeta.fileSize,
      });

      navigate('/quotations');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save confirmed quotation.');
    } finally {
      setSaving(false);
    }
  };

  const renderInputCell = (fieldKey, type = 'text', placeholder = 'Not Found') => {
    const uncertain = isUncertain(fieldKey) && (form[fieldKey] === '' || form[fieldKey] === null);
    return (
      <div className="flex items-center gap-2">
        <input
          type={type}
          step={type === 'number' ? '0.01' : undefined}
          value={form[fieldKey]}
          onChange={(e) => setForm({ ...form, [fieldKey]: e.target.value })}
          placeholder={placeholder}
          className={`input-field text-xs ${
            uncertain
              ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-500/10 dark:border-amber-500/50'
              : ''
          }`}
        />
        {uncertain && (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 shrink-0">
            Not Found
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-1">
        <Link
          to="/quotations"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Quotations
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Quotation PDF Upload &amp; Automatic Extraction
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload a quotation PDF to extract amounts, taxes, and client details into an editable table for confirmation.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* PDF Upload Dropzone */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            1. Upload Quotation PDF
          </h2>
          {tempMeta && (
            <div className="flex items-center gap-3 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                <FileText className="w-3.5 h-3.5 inline mr-1" />
                {tempMeta.originalName} ({formatFileSize(tempMeta.fileSize)})
              </span>
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="btn-secondary text-xs py-1 px-2.5"
              >
                <Eye className="w-3.5 h-3.5" />
                {showPreview ? 'Hide PDF' : 'Preview PDF'}
              </button>
              <a
                href={buildAuthorizedDownloadUrl(`/quotations/temp/${tempMeta.tempFileName}`)}
                download={tempMeta.originalName}
                className="btn-secondary text-xs py-1 px-2.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            </div>
          )}
        </div>

        <label className="flex flex-col items-center justify-center gap-2 p-7 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-slate-400 dark:hover:border-indigo-500 cursor-pointer transition-colors">
          {extracting ? (
            <>
              <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Uploading ({uploadProgress}%) &amp; Extracting Quotation Data...
              </span>
            </>
          ) : (
            <>
              <Upload className="w-7 h-7 text-slate-500" />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {selectedFile ? `Uploaded: ${selectedFile.name} (Click to replace)` : 'Click to upload Quotation PDF (max 25 MB)'}
              </span>
              <span className="text-[11px] text-slate-500">
                Supports text-based PDFs and scanned PDFs (OCR)
              </span>
            </>
          )}
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={(e) => handlePdfSelect(e.target.files?.[0])}
            className="hidden"
          />
        </label>

        {uploadProgress > 0 && extracting && (
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        )}

        {tempMeta?.duplicateQuotation && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Duplicate PDF Detected: This exact file was already saved as{' '}
              <strong>{tempMeta.duplicateQuotation.quotationNumber}</strong> (
              {tempMeta.duplicateQuotation.clientName}). Duplicate quotation records are prevented.
            </span>
          </div>
        )}
      </div>

      {/* Side-by-Side PDF Preview & Editable Extracted Data Table */}
      {tempMeta && (
        <div className={`grid grid-cols-1 ${showPreview ? 'lg:grid-cols-12' : ''} gap-6`}>
          {showPreview && (
            <div className="lg:col-span-5 card-surface overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                PDF Preview
              </div>
              <iframe
                title="Quotation PDF Preview"
                src={buildAuthorizedDownloadUrl(`/quotations/temp/${tempMeta.tempFileName}`)}
                className="w-full h-[640px] bg-white"
              />
            </div>
          )}

          <div className={`${showPreview ? 'lg:col-span-7' : ''} card-surface overflow-hidden`}>
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  2. Verify &amp; Edit Extracted Quotation Data
                </h2>
                <p className="text-[11px] text-slate-500">
                  Extraction Status: <strong>{form.extractionStatus}</strong> — Edit any field before confirming.
                </p>
              </div>
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {formatCurrency(num(form.totalAmount), form.currency)}
              </span>
            </div>

            {totalMismatch && (
              <div className="mx-5 mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Subtotal ({form.subTotal}) + Tax ({form.taxAmount || 0}) - Discount ({form.discount || 0}) ={' '}
                  <strong>{computedExpectedTotal}</strong>, which differs from Total Amount ({form.totalAmount}).
                </span>
              </div>
            )}

            <div className="p-5 overflow-x-auto">
              <table className="w-full text-left text-xs border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 w-48 font-semibold">Field</th>
                    <th className="px-4 py-2.5 font-semibold">Extracted Value (Editable)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Quotation Number</td>
                    <td className="px-4 py-2">{renderInputCell('quotationNumber')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Client / Company Name *</td>
                    <td className="px-4 py-2">{renderInputCell('clientName')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Quotation Date</td>
                    <td className="px-4 py-2">{renderInputCell('quotationDate', 'date')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Expiry Date</td>
                    <td className="px-4 py-2">{renderInputCell('validUntil', 'date')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Linked Project</td>
                    <td className="px-4 py-2">
                      <select
                        value={form.projectId}
                        onChange={(e) => {
                          const p = projects.find((x) => x._id === e.target.value);
                          setForm({
                            ...form,
                            projectId: e.target.value,
                            projectName: p ? p.name : form.projectName,
                          });
                        }}
                        className="input-field text-xs"
                      >
                        <option value="">{form.projectName ? `Extracted: ${form.projectName} (Unlinked)` : 'Standalone / Select Project'}</option>
                        {projects.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} ({p.projectId})
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Item / Service Description</td>
                    <td className="px-4 py-2">{renderInputCell('description')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Quantity</td>
                    <td className="px-4 py-2">{renderInputCell('quantity', 'number')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Unit Price</td>
                    <td className="px-4 py-2">{renderInputCell('unitPrice', 'number')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Subtotal</td>
                    <td className="px-4 py-2">{renderInputCell('subTotal', 'number')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">GST / Tax Amount</td>
                    <td className="px-4 py-2">{renderInputCell('taxAmount', 'number')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Discount</td>
                    <td className="px-4 py-2">{renderInputCell('discount', 'number')}</td>
                  </tr>
                  <tr className="bg-slate-50/70 dark:bg-slate-950/70">
                    <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">Final Total Amount</td>
                    <td className="px-4 py-2">{renderInputCell('totalAmount', 'number')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-slate-600 dark:text-slate-400">Currency</td>
                    <td className="px-4 py-2">
                      <select
                        value={form.currency}
                        onChange={(e) => setForm({ ...form, currency: e.target.value })}
                        className="input-field text-xs"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2">
              <Link to="/quotations" className="btn-secondary text-xs">
                Cancel
              </Link>
              <button
                type="button"
                disabled={saving || Boolean(tempMeta?.duplicateQuotation)}
                onClick={() => handleConfirmSave('Draft')}
                className="btn-secondary text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                Save as Draft
              </button>
              <button
                type="button"
                disabled={saving || Boolean(tempMeta?.duplicateQuotation)}
                onClick={() => handleConfirmSave(isAdmin ? 'Approved' : 'Pending Approval')}
                className="btn-primary text-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {saving
                  ? 'Saving...'
                  : isAdmin
                  ? 'Confirm & Save Quotation'
                  : 'Confirm & Send for Admin Approval'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
