import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  MessageSquarePlus,
  User,
  Upload,
  Download,
  Trash2,
  FileCode2,
  DollarSign,
  Github,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import SortableHeader from '../components/SortableHeader';
import {
  formatDate,
  formatDateTime,
  toDateInputValue,
  formatFileSize,
  getStatusBadgeClass,
  getPriorityBadgeClass,
  formatCurrency,
  getQuotationBadgeClass,
  getMonacoLanguage,
} from '../utils/formatters';

function compareValues(a, b, direction = 'asc') {
  const dir = direction === 'asc' ? 1 : -1;
  if (a === b) return 0;
  if (a === null || a === undefined) return 1 * dir;
  if (b === null || b === undefined) return -1 * dir;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * dir;
}

export default function ProjectDetailsPage() {
  const { id } = useParams();
  const { hasRole, user } = useAuth();
  const { theme } = useTheme();

  const [project, setProject] = useState(null);
  const [repository, setRepository] = useState(null);
  const [projectQuotations, setProjectQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingStage, setEditingStage] = useState(null);
  const [stageForm, setStageForm] = useState({});
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [projectForm, setProjectForm] = useState({});
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  // Embedded Uploads & Source Code Repository State
  const [folderPath, setFolderPath] = useState('Frontend/src');
  const [version, setVersion] = useState('v1.0.0');
  const [versionDescription, setVersionDescription] = useState('');
  const [uploadFilesList, setUploadFilesList] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkingGithub, setLinkingGithub] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileContent, setFileContent] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [fileSort, setFileSort] = useState({ key: 'uploadedAt', direction: 'desc' });
  const [stageSort, setStageSort] = useState({ key: 'order', direction: 'asc' });

  const loadAll = useCallback(async () => {
    try {
      const [projRes, repoRes, quoteRes] = await Promise.all([
        api.get(`/projects/${id}`),
        api.get(`/repositories/${id}`),
        api.get(`/quotations?projectId=${id}`).catch(() => ({ data: { quotations: [] } })),
      ]);
      setProject(projRes.data.project);
      setRepository(repoRes.data.repository);
      setProjectQuotations(quoteRes.data.quotations || []);
      setGithubUrl(repoRes.data.repository?.githubUrl || '');
      setVersion(`v1.${(repoRes.data.repository?.versions || []).length}.0`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load project.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSort = (setter) => (key) => {
    setter((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortedStages = useMemo(() => {
    const list = [...(project?.stages || [])];
    return list.sort((a, b) => {
      switch (stageSort.key) {
        case 'order':
          return compareValues(a.order, b.order, stageSort.direction);
        case 'name':
          return compareValues(a.name, b.name, stageSort.direction);
        case 'status':
          return compareValues(a.status, b.status, stageSort.direction);
        case 'startDate':
          return compareValues(
            a.startDate ? new Date(a.startDate).getTime() : 0,
            b.startDate ? new Date(b.startDate).getTime() : 0,
            stageSort.direction
          );
        case 'expectedEndDate':
          return compareValues(
            a.expectedEndDate ? new Date(a.expectedEndDate).getTime() : 0,
            b.expectedEndDate ? new Date(b.expectedEndDate).getTime() : 0,
            stageSort.direction
          );
        case 'assignedTo':
          return compareValues(a.assignedTo?.name || '', b.assignedTo?.name || '', stageSort.direction);
        case 'progress':
          return compareValues(a.progress || 0, b.progress || 0, stageSort.direction);
        default:
          return 0;
      }
    });
  }, [project?.stages, stageSort]);

  const sortedFiles = useMemo(() => {
    const list = [...(repository?.uploadedFiles || [])];
    return list.sort((a, b) => {
      switch (fileSort.key) {
        case 'relativePath':
          return compareValues(a.relativePath || a.originalName, b.relativePath || b.originalName, fileSort.direction);
        case 'version':
          return compareValues(a.version, b.version, fileSort.direction);
        case 'fileSize':
          return compareValues(a.fileSize || 0, b.fileSize || 0, fileSort.direction);
        case 'uploadedByName':
          return compareValues(a.uploadedByName || '', b.uploadedByName || '', fileSort.direction);
        case 'uploadedAt':
          return compareValues(
            a.uploadedAt ? new Date(a.uploadedAt).getTime() : 0,
            b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0,
            fileSort.direction
          );
        default:
          return 0;
      }
    });
  }, [repository?.uploadedFiles, fileSort]);

  const openStageModal = (stage) => {
    setEditingStage(stage);
    setStageForm({
      status: stage.status,
      progress: stage.progress || 0,
      startDate: toDateInputValue(stage.startDate),
      expectedEndDate: toDateInputValue(stage.expectedEndDate),
      completionDate: toDateInputValue(stage.completionDate),
      assignedTo: stage.assignedTo?._id || stage.assignedTo || '',
      notes: stage.notes || '',
    });
  };

  const handleSaveStage = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put(`/projects/${id}/stages/${editingStage._id}`, stageForm);
      setProject(data.project);
      setEditingStage(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update stage.');
    } finally {
      setSaving(false);
    }
  };

  const openProjectEdit = () => {
    setProjectForm({
      name: project.name,
      description: project.description,
      objectives: project.objectives || '',
      projectType: project.projectType || 'Project',
      category: project.category || '',
      technologies: (project.technologies || []).join(', '),
      startDate: toDateInputValue(project.startDate),
      expectedEndDate: toDateInputValue(project.expectedEndDate),
      actualEndDate: toDateInputValue(project.actualEndDate),
      priority: project.priority,
      status: project.status,
    });
    setEditProjectOpen(true);
  };

  const handleSaveProject = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put(`/projects/${id}`, projectForm);
      setProject(data.project);
      setEditProjectOpen(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update project.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      const { data } = await api.post(`/projects/${id}/notes`, { text: noteText });
      setProject(data.project);
      setNoteText('');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add note.');
    }
  };

  const handleUploadFiles = async (e) => {
    e.preventDefault();
    if (!uploadFilesList.length) return;
    setUploading(true);
    setUploadStatus('');
    try {
      const fd = new FormData();
      Array.from(uploadFilesList).forEach((f) => fd.append('files', f));
      fd.append('folderPath', folderPath);
      fd.append('version', version);
      fd.append('versionDescription', versionDescription || 'Project file upload');

      const { data } = await api.post(`/repositories/${id}/upload`, fd);
      setRepository(data.repository);
      setUploadFilesList([]);
      setVersionDescription('');
      setVersion(`v1.${(data.repository?.versions || []).length}.0`);
      setUploadStatus('Files uploaded securely inside this project.');
    } catch (err) {
      setUploadStatus(err.response?.data?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handlePreviewFile = async (fileDoc) => {
    setSelectedFile(fileDoc);
    setPreviewLoading(true);
    try {
      const { data } = await api.get(`/repositories/files/${fileDoc._id}/content`);
      setFileContent(data.content || data.message || '// No preview available.');
    } catch (err) {
      setFileContent(`// Unable to load preview: ${err.response?.data?.message || err.message}`);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDeleteFile = async (fileId) => {
    if (!window.confirm('Delete this uploaded file from the project?')) return;
    try {
      await api.delete(`/repositories/files/${fileId}`);
      if (selectedFile?._id === fileId) {
        setSelectedFile(null);
        setFileContent('');
      }
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Delete failed.');
    }
  };

  const handleConnectGithub = async (e) => {
    e.preventDefault();
    if (!githubUrl.trim()) return;
    setLinkingGithub(true);
    try {
      const { data } = await api.put(`/repositories/${id}/github`, { githubUrl });
      setRepository(data.repository);
      setUploadStatus('GitHub repository linked (read-only metadata synced).');
    } catch (err) {
      setUploadStatus(err.response?.data?.message || 'Failed to link GitHub repository.');
    } finally {
      setLinkingGithub(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading project details..." />;
  if (error || !project) {
    return <div className="card-surface p-6 text-rose-600 text-sm">{error || 'Project not found.'}</div>;
  }

  const canEditProject = hasRole('Admin');
  const canEditStages = hasRole('Admin', 'Developer');
  const isAllocatedManager =
    project.projectManager?._id === user?._id || project.projectManager === user?._id;
  const pendingQuotation = projectQuotations.find((q) => q.status === 'Pending Approval');

  const handleQuotationDecision = async (quotationId, status) => {
    try {
      await api.put(`/quotations/${quotationId}/status`, { status });
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update quotation.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link to="/projects" className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Projects
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
            <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {project.projectId}
            </span>
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
              {project.projectType || 'Project'}
            </span>
            <span className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${getStatusBadgeClass(project.status)}`}>
              {project.status}
            </span>
            <span className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${getPriorityBadgeClass(project.priority)}`}>
              {project.priority}
            </span>
            {project.isDelayed && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                <AlertTriangle className="w-3.5 h-3.5" />
                Delayed by {project.delayedDays} days
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href="#project-uploads" className="btn-primary">
            <Upload className="w-4 h-4" />
            Project Uploads
          </a>
          {canEditProject && (
            <button type="button" onClick={openProjectEdit} className="btn-secondary">
              <Edit3 className="w-4 h-4" />
              Edit Details
            </button>
          )}
        </div>
      </div>

      {/* Overview Metrics + Quotation Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Overall Progress</p>
          <p className="text-2xl font-bold mt-1">{project.progress || 0}%</p>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-2 overflow-hidden">
            <div
              className="h-full rounded-full bg-slate-900 dark:bg-indigo-500"
              style={{ width: `${project.progress || 0}%` }}
            />
          </div>
        </div>

        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Start → Expected End</p>
          <p className="text-sm font-semibold mt-1 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-500" />
            {formatDate(project.startDate)} → {formatDate(project.expectedEndDate)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Actual End: {formatDate(project.actualEndDate)}
          </p>
        </div>

        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Schedule Health</p>
          <p className={`text-lg font-bold mt-1 flex items-center gap-1.5 ${project.isDelayed ? 'text-rose-600' : 'text-emerald-600'}`}>
            <Clock className="w-4 h-4" />
            {project.status === 'Completed'
              ? 'Completed'
              : project.isDelayed
              ? `${project.delayedDays} days overdue`
              : `${project.remainingDays} days remaining`}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Delayed Stages: {project.delayedStagesCount || 0}
          </p>
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5" />
              Project Quotation
            </p>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getQuotationBadgeClass(project.quotation?.status)}`}>
              {project.quotation?.status || 'Draft'}
            </span>
          </div>
          <p className="text-2xl font-bold mt-1">
            {formatCurrency(project.quotation?.amount, project.quotation?.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            PM: {project.projectManager?.name || 'Unassigned'} • Ref: {project.quotation?.referenceId || '—'}
          </p>
        </div>
      </div>

      {/* Project Manager Quotation Creation & Admin Finalization Banner */}
      {(pendingQuotation || (project.quotation?.status !== 'Approved' && (isAllocatedManager || canEditProject))) && (
        <div className="card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 border-l-indigo-600">
          {pendingQuotation ? (
            <>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Quotation {pendingQuotation.quotationNumber} Awaiting Admin Approval
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Uploaded by {pendingQuotation.createdByName || 'Project Manager'}
                  {pendingQuotation.originalName ? ` • File: ${pendingQuotation.originalName}` : ''}
                  {pendingQuotation.totalAmount > 0
                    ? ` • Amount: ${formatCurrency(pendingQuotation.totalAmount, pendingQuotation.currency)}`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {pendingQuotation.fileUrl && (
                  <a
                    href={buildAuthorizedDownloadUrl(`/quotations/${pendingQuotation._id}/file`)}
                    className="btn-secondary text-xs py-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download File
                  </a>
                )}
                {canEditProject ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleQuotationDecision(pendingQuotation._id, 'Approved')}
                      className="btn-primary text-xs py-1.5"
                    >
                      Approve &amp; Finalize
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuotationDecision(pendingQuotation._id, 'Rejected')}
                      className="btn-secondary text-xs py-1.5 text-rose-600"
                    >
                      Reject
                    </button>
                  </>
                ) : (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                    Sent to Admin for finalization
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Quotation Not Finalized Yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Allocated Project Manager ({project.projectManager?.name || 'Manager'}) should create the quotation and send it to Admin for approval &amp; finalization.
                </p>
              </div>
              <Link
                to={`/quotations/new?projectId=${project._id}`}
                className="btn-primary text-xs py-1.5 shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Quotation File
              </Link>
            </>
          )}
        </div>
      )}

      {/* Description & Team */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card-surface p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold mb-1">Description</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{project.description}</p>
          </div>
          {project.objectives && (
            <div>
              <h3 className="text-sm font-semibold mb-1">Objectives</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">{project.objectives}</p>
            </div>
          )}
          {project.quotation?.notes && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                Quotation Terms / Notes
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">{project.quotation.notes}</p>
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold mb-2">Technology Stack</h3>
            <div className="flex flex-wrap gap-2">
              {(project.technologies || []).map((t) => (
                <span
                  key={t}
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="card-surface p-5 space-y-3">
          <h3 className="text-sm font-semibold">Assigned Team</h3>
          <div className="space-y-2.5 max-h-56 overflow-y-auto">
            {(project.teamMembers || []).map((m) => (
              <div
                key={m._id}
                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-slate-900 dark:bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {m.name?.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{m.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{m.jobTitle || m.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(project.projectManager?._id === m._id || project.projectManager === m._id) && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                      Project Manager
                    </span>
                  )}
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                    {m.role}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* EMBEDDED PROJECT UPLOADS & SOURCE CODE SECTION */}
      <div id="project-uploads" className="card-surface p-5 space-y-5 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold">Project Source Code & File Uploads</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload source files or ZIP bundles directly to this project. Preview code in Monaco Editor below.
            </p>
          </div>
          {repository?.githubUrl && (
            <a
              href={repository.githubUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs py-1.5"
            >
              <Github className="w-3.5 h-3.5" />
              Open GitHub
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {uploadStatus && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{uploadStatus}</span>
          </div>
        )}

        {canEditStages && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <form onSubmit={handleUploadFiles} className="xl:col-span-2 p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Folder Path</label>
                  <input
                    type="text"
                    value={folderPath}
                    onChange={(e) => setFolderPath(e.target.value)}
                    placeholder="Frontend/src"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Version</label>
                  <input
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="v1.0.0"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Description</label>
                  <input
                    type="text"
                    value={versionDescription}
                    onChange={(e) => setVersionDescription(e.target.value)}
                    placeholder="Upload notes..."
                    className="input-field"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  type="file"
                  multiple
                  accept=".js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.hpp,.html,.css,.scss,.json,.sql,.md,.pdf,.zip,.txt"
                  onChange={(e) => setUploadFilesList(e.target.files)}
                  className="flex-1 text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-900 dark:file:bg-indigo-600 file:text-white"
                />
                <button type="submit" disabled={uploading || !uploadFilesList.length} className="btn-primary text-xs">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Uploading...' : 'Upload Files'}
                </button>
              </div>
            </form>

            <form onSubmit={handleConnectGithub} className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 flex flex-col justify-between">
              <div>
                <label className="block text-[11px] font-medium mb-1 flex items-center gap-1.5">
                  <Github className="w-3.5 h-3.5" />
                  Link GitHub Repository (Optional)
                </label>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="input-field"
                />
              </div>
              <button type="submit" disabled={linkingGithub} className="btn-secondary text-xs w-full">
                {linkingGithub ? 'Syncing...' : 'Link & Sync Metadata'}
              </button>
            </form>
          </div>
        )}

        {/* Uploaded Files Sortable Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <SortableHeader label="File Path" sortKey="relativePath" sortConfig={fileSort} onSort={handleSort(setFileSort)} />
                <SortableHeader label="Version" sortKey="version" sortConfig={fileSort} onSort={handleSort(setFileSort)} />
                <SortableHeader label="Size" sortKey="fileSize" sortConfig={fileSort} onSort={handleSort(setFileSort)} />
                <SortableHeader label="Uploaded By" sortKey="uploadedByName" sortConfig={fileSort} onSort={handleSort(setFileSort)} />
                <SortableHeader label="Date" sortKey="uploadedAt" sortConfig={fileSort} onSort={handleSort(setFileSort)} />
                <th className="px-4 py-3 text-right uppercase tracking-wider text-[11px] font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedFiles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No source code or files uploaded to this project yet.
                  </td>
                </tr>
              ) : (
                sortedFiles.map((f) => (
                  <tr
                    key={f._id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      selectedFile?._id === f._id ? 'bg-slate-100 dark:bg-indigo-500/10' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handlePreviewFile(f)}
                        className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                        <span>{f.relativePath || f.originalName}</span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{f.version}</td>
                    <td className="px-4 py-2.5 text-slate-500">{formatFileSize(f.fileSize)}</td>
                    <td className="px-4 py-2.5">{f.uploadedByName || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-500">{formatDateTime(f.uploadedAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={buildAuthorizedDownloadUrl(`/repositories/files/${f._id}/download`)}
                          className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        {canEditStages && (
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(f._id)}
                            className="p-1.5 rounded hover:bg-rose-100 dark:hover:bg-rose-500/10 text-rose-500"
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

        {/* Inline Monaco Preview when a file is selected */}
        {selectedFile && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold truncate">{selectedFile.relativePath || selectedFile.originalName}</span>
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close Preview
              </button>
            </div>
            <div className="h-[360px]">
              {previewLoading ? (
                <LoadingSpinner label="Loading code preview..." />
              ) : (
                <Editor
                  height="360px"
                  theme={theme === 'dark' ? 'vs-dark' : 'light'}
                  language={getMonacoLanguage(selectedFile.originalName || '')}
                  value={fileContent}
                  options={{ readOnly: true, minimap: { enabled: false }, fontSize: 13, wordWrap: 'on' }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* 10-Stage Lifecycle Sortable Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold">10-Stage Project Lifecycle</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click column headers to sort stages from Project Initiation through Completion.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <SortableHeader label="#" sortKey="order" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                <SortableHeader label="Stage Name" sortKey="name" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                <SortableHeader label="Status" sortKey="status" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                <SortableHeader label="Start Date" sortKey="startDate" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                <SortableHeader label="Expected End" sortKey="expectedEndDate" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                <SortableHeader label="Assignee" sortKey="assignedTo" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                <SortableHeader label="Progress" sortKey="progress" sortConfig={stageSort} onSort={handleSort(setStageSort)} />
                {canEditStages && <th className="px-4 py-3 text-right uppercase tracking-wider text-[11px] font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedStages.map((stage) => {
                const isStageDelayed =
                  stage.status === 'Delayed' ||
                  (stage.status !== 'Completed' &&
                    stage.expectedEndDate &&
                    new Date(stage.expectedEndDate) < new Date());
                return (
                  <tr key={stage._id} className={isStageDelayed ? 'bg-rose-50/40 dark:bg-rose-500/5' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}>
                    <td className="px-4 py-3 font-semibold">{stage.order}</td>
                    <td className="px-4 py-3 font-semibold flex items-center gap-2">
                      {stage.status === 'Completed' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                      <span>{stage.name}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getStatusBadgeClass(isStageDelayed && stage.status !== 'Completed' ? 'Delayed' : stage.status)}`}>
                        {isStageDelayed && stage.status !== 'Completed' ? 'Delayed' : stage.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(stage.startDate)}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(stage.expectedEndDate)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-slate-400" />
                        {stage.assignedTo?.name || 'Unassigned'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{stage.progress || 0}%</td>
                    {canEditStages && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openStageModal(stage)}
                          className="btn-secondary py-1 px-2.5 text-xs"
                        >
                          Update
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Project Notes */}
      <div className="card-surface p-5 space-y-4">
        <h3 className="text-sm font-semibold">Project Notes & Updates</h3>
        {canEditStages && (
          <form onSubmit={handleAddNote} className="flex gap-2">
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Add a milestone note or status update..."
              className="input-field flex-1"
            />
            <button type="submit" className="btn-primary">
              <MessageSquarePlus className="w-4 h-4" />
              Add Note
            </button>
          </form>
        )}

        <div className="space-y-2.5">
          {(project.notes || []).length === 0 ? (
            <p className="text-xs text-slate-500">No project notes recorded yet.</p>
          ) : (
            project.notes.map((n) => (
              <div
                key={n._id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold">{n.authorName}</span>
                  <span className="text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{n.text}</p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Update Stage Modal */}
      <Modal
        isOpen={Boolean(editingStage)}
        onClose={() => setEditingStage(null)}
        title={`Update Stage: ${editingStage?.name || ''}`}
      >
        <form onSubmit={handleSaveStage} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Stage Status</label>
              <select
                value={stageForm.status || 'Not Started'}
                onChange={(e) => setStageForm({ ...stageForm, status: e.target.value })}
                className="input-field"
              >
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Delayed">Delayed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Progress ({stageForm.progress || 0}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={stageForm.progress || 0}
                onChange={(e) => setStageForm({ ...stageForm, progress: Number(e.target.value) })}
                className="w-full accent-slate-900 dark:accent-indigo-500 mt-2"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={stageForm.startDate || ''}
                onChange={(e) => setStageForm({ ...stageForm, startDate: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Expected End Date</label>
              <input
                type="date"
                value={stageForm.expectedEndDate || ''}
                onChange={(e) => setStageForm({ ...stageForm, expectedEndDate: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Completion Date</label>
              <input
                type="date"
                value={stageForm.completionDate || ''}
                onChange={(e) => setStageForm({ ...stageForm, completionDate: e.target.value })}
                className="input-field"
              />
            </div>

            {canEditProject && (
              <div>
                <label className="block text-xs font-medium mb-1">Assigned Team Member</label>
                <select
                  value={stageForm.assignedTo || ''}
                  onChange={(e) => setStageForm({ ...stageForm, assignedTo: e.target.value })}
                  className="input-field"
                >
                  <option value="">Unassigned</option>
                  {(project.teamMembers || []).map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Stage Notes</label>
              <textarea
                rows={3}
                value={stageForm.notes || ''}
                onChange={(e) => setStageForm({ ...stageForm, notes: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setEditingStage(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Stage'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Project Modal */}
      <Modal
        isOpen={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        title="Edit Project Details"
      >
        <form onSubmit={handleSaveProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Name</label>
              <input
                type="text"
                required
                value={projectForm.name || ''}
                onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select
                value={projectForm.projectType || 'Project'}
                onChange={(e) => setProjectForm({ ...projectForm, projectType: e.target.value })}
                className="input-field"
              >
                <option value="Project">Project</option>
                <option value="Workshop / Educational Program">Workshop / Educational Program</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                type="text"
                value={projectForm.category || ''}
                onChange={(e) => setProjectForm({ ...projectForm, category: e.target.value })}
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={2}
                required
                value={projectForm.description || ''}
                onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={projectForm.status || 'Planning'}
                onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })}
                className="input-field"
              >
                <option value="Not Started">Not Started</option>
                <option value="Planning">Planning</option>
                <option value="In Progress">In Progress</option>
                <option value="On Hold">On Hold</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={projectForm.priority || 'Medium'}
                onChange={(e) => setProjectForm({ ...projectForm, priority: e.target.value })}
                className="input-field"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expected End Date</label>
              <input
                type="date"
                value={projectForm.expectedEndDate || ''}
                onChange={(e) => setProjectForm({ ...projectForm, expectedEndDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Actual Completion Date</label>
              <input
                type="date"
                value={projectForm.actualEndDate || ''}
                onChange={(e) => setProjectForm({ ...projectForm, actualEndDate: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setEditProjectOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Updating...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
