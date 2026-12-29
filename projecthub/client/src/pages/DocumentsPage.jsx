import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, Upload, Download, Trash2, Eye } from 'lucide-react';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime, formatFileSize } from '../utils/formatters';

export default function DocumentsPage() {
  const { hasRole } = useAuth();
  const [searchParams] = useSearchParams();

  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(searchParams.get('projectId') || 'all');
  const [uploadProjectId, setUploadProjectId] = useState('');
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  const loadDocuments = useCallback(async (pid) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/documents/${pid || 'all'}`);
      setDocuments(data.documents || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api.get('/projects').then((res) => {
      const list = res.data.projects || [];
      setProjects(list);
      if (list.length > 0) setUploadProjectId(list[0]._id);
    });
  }, []);

  useEffect(() => {
    loadDocuments(selectedProjectId);
  }, [selectedProjectId, loadDocuments]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || !uploadProjectId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('description', description);
      await api.post(`/documents/${uploadProjectId}/upload`, fd);
      setFile(null);
      setDescription('');
      await loadDocuments(selectedProjectId);
    } catch (err) {
      alert(err.response?.data?.message || 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId) => {
    if (!window.confirm('Delete this document?')) return;
    try {
      await api.delete(`/documents/file/${docId}`);
      await loadDocuments(selectedProjectId);
    } catch (err) {
      alert(err.response?.data?.message || 'Delete failed.');
    }
  };

  const isPreviewable = (fileType = '') =>
    ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.txt', '.md'].includes(fileType.toLowerCase());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Project Documents</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Upload specs, PDFs, Office files, images, and ZIP bundles with role-based access.
          </p>
        </div>

        <select
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="input-field max-w-xs"
        >
          <option value="all">All Authorized Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} ({p.projectId})
            </option>
          ))}
        </select>
      </div>

      {hasRole('Admin', 'Project Manager', 'Developer') && (
        <form onSubmit={handleUpload} className="card-surface p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Project</label>
            <select
              value={uploadProjectId}
              onChange={(e) => setUploadProjectId(e.target.value)}
              className="input-field"
            >
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. SRS Specification v2"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Document File</label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.gif,.webp,.svg,.zip,.txt,.md"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-500 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-indigo-600 file:text-white"
            />
          </div>
          <button type="submit" disabled={uploading || !file} className="btn-primary">
            <Upload className="w-4 h-4" />
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </form>
      )}

      {loading ? (
        <LoadingSpinner label="Loading documents..." />
      ) : documents.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          No documents uploaded for this selection yet.
        </div>
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 dark:bg-navy-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
              <tr>
                <th className="p-3.5">Document</th>
                <th className="p-3.5">Project</th>
                <th className="p-3.5">Description</th>
                <th className="p-3.5">Size</th>
                <th className="p-3.5">Uploaded By</th>
                <th className="p-3.5">Date</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {documents.map((d) => (
                <tr key={d._id} className="hover:bg-slate-50 dark:hover:bg-navy-900/60">
                  <td className="p-3.5 font-semibold flex items-center gap-2">
                    <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                    {d.originalName}
                  </td>
                  <td className="p-3.5 text-slate-500">{d.projectId?.name}</td>
                  <td className="p-3.5 text-slate-500">{d.description || '—'}</td>
                  <td className="p-3.5">{formatFileSize(d.fileSize)}</td>
                  <td className="p-3.5">{d.uploadedBy?.name}</td>
                  <td className="p-3.5 text-slate-500">{formatDateTime(d.uploadedAt)}</td>
                  <td className="p-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {isPreviewable(d.fileType) && (
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(d)}
                          className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-cyan-500"
                          title="Preview"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      )}
                      <a
                        href={buildAuthorizedDownloadUrl(`/documents/file/${d._id}/download`)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-indigo-500"
                        title="Download"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      {hasRole('Admin', 'Project Manager', 'Developer') && (
                        <button
                          type="button"
                          onClick={() => handleDelete(d._id)}
                          className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={`Preview: ${previewDoc?.originalName || ''}`}
        maxWidth="max-w-4xl"
      >
        {previewDoc && (
          <div className="h-[70vh] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white">
            {['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(previewDoc.fileType.toLowerCase()) ? (
              <img
                src={buildAuthorizedDownloadUrl(`/documents/file/${previewDoc._id}/download?inline=true`)}
                alt={previewDoc.originalName}
                className="w-full h-full object-contain bg-slate-950"
              />
            ) : (
              <iframe
                title={previewDoc.originalName}
                src={buildAuthorizedDownloadUrl(`/documents/file/${previewDoc._id}/download?inline=true`)}
                className="w-full h-full"
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
