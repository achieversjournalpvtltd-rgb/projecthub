import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  Folder,
  FolderOpen,
  FileCode2,
  Upload,
  Download,
  Trash2,
  Github,
  History,
  ExternalLink,
  GitCommit,
  Star,
  GitFork,
  ShieldCheck,
} from 'lucide-react';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime, formatFileSize, getMonacoLanguage } from '../utils/formatters';

function FolderTreeNode({ node, selectedFileId, onSelectFile, depth = 0 }) {
  const [expanded, setExpanded] = useState(true);

  if (node.type === 'file') {
    const isSelected = selectedFileId === node.fileId;
    return (
      <button
        type="button"
        onClick={() => onSelectFile(node)}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        className={`w-full text-left py-1.5 pr-3 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
          isSelected
            ? 'bg-indigo-600 text-white'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          <FileCode2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{node.name}</span>
        </span>
        <span className={`text-[10px] ${isSelected ? 'text-indigo-100' : 'text-slate-400'}`}>
          {node.version}
        </span>
      </button>
    );
  }

  return (
    <div>
      {node.name !== 'root' && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className="w-full text-left py-1.5 pr-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
        >
          {expanded ? (
            <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
      )}
      {expanded &&
        (node.children || []).map((child) => (
          <FolderTreeNode
            key={child.fileId || child.path || child.name}
            node={child}
            selectedFileId={selectedFileId}
            onSelectFile={onSelectFile}
            depth={node.name === 'root' ? 0 : depth + 1}
          />
        ))}
    </div>
  );
}

export default function CodeRepositoryPage() {
  const { projectId: routeProjectId } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const { theme } = useTheme();

  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(routeProjectId || '');
  const [repository, setRepository] = useState(null);
  const [tree, setTree] = useState(null);
  const [loading, setLoading] = useState(true);

  const [selectedFile, setSelectedFile] = useState(null);
  const [fileContent, setFileContent] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  const [folderPath, setFolderPath] = useState('Frontend/src');
  const [version, setVersion] = useState('v1.1.0');
  const [versionDescription, setVersionDescription] = useState('');
  const [uploadFilesList, setUploadFilesList] = useState([]);
  const [uploading, setUploading] = useState(false);

  const [githubUrl, setGithubUrl] = useState('');
  const [linkingGithub, setLinkingGithub] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    api.get('/projects').then((res) => {
      const list = res.data.projects || [];
      setProjects(list);
      if (!routeProjectId && list.length > 0) {
        setSelectedProjectId(list[0]._id);
      }
    });
  }, [routeProjectId]);

  useEffect(() => {
    if (routeProjectId) setSelectedProjectId(routeProjectId);
  }, [routeProjectId]);

  const loadRepo = useCallback(async (pid) => {
    if (!pid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.get(`/repositories/${pid}`);
      setRepository(data.repository);
      setTree(data.tree);
      setGithubUrl(data.repository.githubUrl || '');

      const firstFile = data.repository.uploadedFiles?.[0];
      if (firstFile) {
        await handlePreviewFile({
          fileId: firstFile._id,
          name: firstFile.originalName,
          path: firstFile.relativePath,
        });
      } else {
        setSelectedFile(null);
        setFileContent('// Upload source code files or a ZIP archive to preview them in Monaco Editor.');
      }
    } catch (err) {
      setStatusMessage(err.response?.data?.message || 'Failed to load repository.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      loadRepo(selectedProjectId);
    }
  }, [selectedProjectId, loadRepo]);

  const handlePreviewFile = async (node) => {
    setSelectedFile(node);
    setPreviewLoading(true);
    try {
      const { data } = await api.get(`/repositories/files/${node.fileId}/content`);
      setSelectedFile({ ...node, ...data.file });
      setFileContent(data.content || data.message || '// No preview available.');
    } catch (err) {
      setFileContent(`// Error loading file preview: ${err.response?.data?.message || err.message}`);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFilesList.length || !selectedProjectId) return;
    setUploading(true);
    setStatusMessage('');
    try {
      const fd = new FormData();
      Array.from(uploadFilesList).forEach((f) => fd.append('files', f));
      fd.append('folderPath', folderPath);
      fd.append('version', version);
      fd.append('versionDescription', versionDescription || 'Updated source files');

      const { data } = await api.post(`/repositories/${selectedProjectId}/upload`, fd);
      setRepository(data.repository);
      setTree(data.tree);
      setUploadFilesList([]);
      setVersionDescription('');
      setStatusMessage('Source code uploaded securely.');
    } catch (err) {
      setStatusMessage(err.response?.data?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (fileId) => {
    if (!window.confirm('Delete this source file from the repository?')) return;
    try {
      await api.delete(`/repositories/files/${fileId}`);
      await loadRepo(selectedProjectId);
    } catch (err) {
      alert(err.response?.data?.message || 'Delete failed.');
    }
  };

  const handleConnectGithub = async (e) => {
    e.preventDefault();
    if (!githubUrl.trim() || !selectedProjectId) return;
    setLinkingGithub(true);
    setStatusMessage('');
    try {
      const { data } = await api.put(`/repositories/${selectedProjectId}/github`, { githubUrl });
      setRepository(data.repository);
      setStatusMessage('GitHub repository linked (read-only metadata & commits synced).');
    } catch (err) {
      setStatusMessage(err.response?.data?.message || 'Failed to link GitHub repository.');
    } finally {
      setLinkingGithub(false);
    }
  };

  const canUpload = hasRole('Admin', 'Developer');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Code Repository</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Securely upload ZIP/source files, inspect folder trees, preview in Monaco Editor, and link GitHub repos.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedProjectId}
            onChange={(e) => {
              setSelectedProjectId(e.target.value);
              navigate(`/repository/${e.target.value}`);
            }}
            className="input-field min-w-[230px]"
          >
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name} ({p.projectId})
              </option>
            ))}
          </select>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-600 dark:text-cyan-300 text-xs flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading repository & source files..." />
      ) : (
        <>
          {/* Upload & GitHub Integration Row */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {canUpload && (
              <form onSubmit={handleUpload} className="card-surface p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Upload className="w-4 h-4 text-indigo-500" />
                    Upload Source Code / ZIP Archive
                  </h3>
                  <span className="text-[11px] text-slate-500">Max 25MB/file • Never executed on server</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Target Folder Path</label>
                    <input
                      type="text"
                      value={folderPath}
                      onChange={(e) => setFolderPath(e.target.value)}
                      placeholder="e.g. Frontend/src/components"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Version Tag</label>
                    <input
                      type="text"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="v1.1.0"
                      className="input-field"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Version Description</label>
                    <input
                      type="text"
                      value={versionDescription}
                      onChange={(e) => setVersionDescription(e.target.value)}
                      placeholder="Describe changes in this upload..."
                      className="input-field"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="file"
                      multiple
                      accept=".js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.hpp,.html,.css,.scss,.json,.sql,.md,.pdf,.zip,.txt"
                      onChange={(e) => setUploadFilesList(e.target.files)}
                      className="block w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={uploading || !uploadFilesList.length}
                  className="btn-primary w-full"
                >
                  <Upload className="w-4 h-4" />
                  {uploading ? 'Uploading Securely...' : 'Upload to Code Repository'}
                </button>
              </form>
            )}

            {/* GitHub Repository Linker */}
            <div className="card-surface p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Github className="w-4 h-4 text-slate-800 dark:text-white" />
                  External GitHub Repository (Read-Only Sync)
                </h3>
                {repository?.githubUrl && (
                  <a
                    href={repository.githubUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-indigo-500 hover:underline flex items-center gap-1"
                  >
                    Open GitHub <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {canUpload && (
                <form onSubmit={handleConnectGithub} className="flex gap-2">
                  <input
                    type="url"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/owner/repository"
                    className="input-field flex-1"
                  />
                  <button type="submit" disabled={linkingGithub} className="btn-secondary">
                    {linkingGithub ? 'Syncing...' : 'Link & Sync'}
                  </button>
                </form>
              )}

              {repository?.githubData ? (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold">{repository.githubData.fullName}</span>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 text-amber-400" />
                        {repository.githubData.stars ?? 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <GitFork className="w-3.5 h-3.5" />
                        {repository.githubData.forks ?? 0}
                      </span>
                      <span>{repository.githubData.language || 'N/A'}</span>
                    </div>
                  </div>
                  {repository.githubData.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{repository.githubData.description}</p>
                  )}
                  {repository.githubData.syncError && (
                    <p className="text-xs text-amber-500">{repository.githubData.syncError}</p>
                  )}
                  {(repository.githubData.commits || []).length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-semibold text-slate-500">Recent Commits</p>
                      {repository.githubData.commits.slice(0, 4).map((c) => (
                        <div key={c.sha} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="flex items-center gap-1.5 truncate">
                            <GitCommit className="w-3 h-3 text-cyan-500 shrink-0" />
                            <span className="font-mono text-indigo-500">{c.sha}</span>
                            <span className="truncate">{c.message}</span>
                          </span>
                          <span className="text-slate-400 shrink-0">{c.author}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No external GitHub repository linked yet. Connect a public GitHub URL to view repository stats and commit history.
                </p>
              )}
            </div>
          </div>

          {/* Explorer + Monaco Code Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Folder Structure */}
            <div className="lg:col-span-4 card-surface p-4 space-y-3 max-h-[580px] overflow-y-auto">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Folder Structure ({repository?.uploadedFiles?.length || 0} files)
              </h3>
              {tree && tree.children?.length > 0 ? (
                <FolderTreeNode
                  node={tree}
                  selectedFileId={selectedFile?._id || selectedFile?.fileId}
                  onSelectFile={handlePreviewFile}
                />
              ) : (
                <p className="text-xs text-slate-500 py-6 text-center">No files uploaded yet.</p>
              )}
            </div>

            {/* Monaco Editor Preview */}
            <div className="lg:col-span-8 card-surface overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-navy-900">
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">
                    {selectedFile?.relativePath || selectedFile?.originalName || 'Select a file to preview'}
                  </p>
                  {selectedFile?.uploadedAt && (
                    <p className="text-[11px] text-slate-500">
                      {selectedFile.version} • {formatFileSize(selectedFile.fileSize)} • Uploaded by{' '}
                      {selectedFile.uploadedByName || 'Developer'} on {formatDateTime(selectedFile.uploadedAt)}
                    </p>
                  )}
                </div>

                {selectedFile && (selectedFile._id || selectedFile.fileId) && (
                  <div className="flex items-center gap-2">
                    <a
                      href={buildAuthorizedDownloadUrl(
                        `/repositories/files/${selectedFile._id || selectedFile.fileId}/download`
                      )}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                    {canUpload && (
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(selectedFile._id || selectedFile.fileId)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-500/10"
                        title="Delete File"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="h-[480px] w-full">
                {previewLoading ? (
                  <LoadingSpinner label="Loading file preview..." />
                ) : (
                  <Editor
                    height="480px"
                    theme={theme === 'dark' ? 'vs-dark' : 'light'}
                    language={getMonacoLanguage(selectedFile?.originalName || selectedFile?.name || '')}
                    value={fileContent}
                    options={{
                      readOnly: true,
                      minimap: { enabled: false },
                      fontSize: 13,
                      wordWrap: 'on',
                      scrollBeyondLastLine: false,
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Upload & Version History */}
          <div className="card-surface p-5 space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-500" />
              Repository Version & Upload History
            </h3>
            {(repository?.versions || []).length === 0 ? (
              <p className="text-xs text-slate-500">No version snapshots recorded yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {repository.versions.map((v) => (
                  <div
                    key={v._id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-indigo-500">{v.version}</span>
                      <span className="text-[11px] text-slate-500">{v.fileCount} file(s) • {formatFileSize(v.totalSize)}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{v.description}</p>
                    <p className="text-[11px] text-slate-400">
                      By {v.uploadedByName || v.uploadedBy?.name} • {formatDateTime(v.uploadedAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
