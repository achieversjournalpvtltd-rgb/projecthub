const path = require('path');
const fs = require('fs');
const AdmZip = require('adm-zip');
const axios = require('axios');
const Repository = require('../models/Repository');
const { Project } = require('../models/Project');
const { canAccessProject, canManageProject } = require('../middleware/auth');
const {
  UPLOADS_ROOT,
  sanitizeFolderPath,
  resolveSafeUploadPath,
} = require('../middleware/upload');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

const TEXT_PREVIEW_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.html',
  '.css',
  '.scss',
  '.json',
  '.sql',
  '.md',
  '.txt',
]);

async function getOrCreateRepo(project, userId) {
  let repo = await Repository.findOne({ projectId: project._id })
    .populate('uploadedFiles.uploadedBy', 'name email role')
    .populate('versions.uploadedBy', 'name email role');

  if (!repo) {
    repo = await Repository.create({
      projectId: project._id,
      repositoryName: `${project.name} Repository`,
      storageLocation: `repositories/${project._id}`,
      uploadedBy: userId,
    });
  }
  return repo;
}

function buildFolderTree(files = []) {
  const root = { name: 'root', type: 'folder', path: '', children: [] };

  for (const file of files) {
    const parts = (file.relativePath || file.originalName).split('/').filter(Boolean);
    let current = root;

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      if (isLast) {
        current.children.push({
          name: part,
          type: 'file',
          fileId: file._id,
          fileType: file.fileType,
          fileSize: file.fileSize,
          version: file.version,
          isZip: file.isZip,
          zipEntries: file.zipEntries || [],
          uploadedAt: file.uploadedAt,
          uploadedByName: file.uploadedByName,
          path: file.relativePath,
        });
      } else {
        const folderPath = parts.slice(0, i + 1).join('/');
        let folder = current.children.find((c) => c.type === 'folder' && c.name === part);
        if (!folder) {
          folder = { name: part, type: 'folder', path: folderPath, children: [] };
          current.children.push(folder);
        }
        current = folder;
      }
    }
  }
  return root;
}

async function getRepository(req, res, next) {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'Access denied to this project repository.' });
    }

    const repo = await getOrCreateRepo(project, req.user._id);
    return res.json({
      repository: repo,
      tree: buildFolderTree(repo.uploadedFiles),
      project: {
        _id: project._id,
        name: project.name,
        projectId: project.projectId,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function uploadFiles(req, res, next) {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });

    const canUpload =
      canManageProject(req.user, project) ||
      (req.user.role === 'Developer' && canAccessProject(req.user, project));

    if (!canUpload) {
      return res.status(403).json({ message: 'Only Admin or assigned Developers can upload code.' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'Please select at least one source code file or ZIP archive.' });
    }

    const repo = await getOrCreateRepo(project, req.user._id);
    const folderPath = sanitizeFolderPath(req.body.folderPath || '');
    const version = (req.body.version || `v1.${repo.versions.length}.0`).trim();
    const versionDescription = (req.body.versionDescription || 'Source code upload').trim();

    let totalSize = 0;
    const addedEntries = [];

    for (const file of req.files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const isZip = ext === '.zip';
      let zipEntries = [];

      if (isZip) {
        try {
          const zip = new AdmZip(file.path);
          zipEntries = zip
            .getEntries()
            .filter((entry) => !entry.isDirectory)
            .map((entry) => entry.entryName.replace(/\\/g, '/'))
            .filter((entryName) => !entryName.includes('..'))
            .slice(0, 200);
        } catch (zipErr) {
          // Safe fallback if archive index cannot be parsed
          zipEntries = [];
        }
      }

      const safeOriginal = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
      const relativePath = folderPath ? `${folderPath}/${safeOriginal}` : safeOriginal;
      const storageLocation = path.relative(UPLOADS_ROOT, file.path);

      totalSize += file.size;

      const fileRecord = {
        fileName: file.filename,
        originalName: file.originalname,
        folderPath,
        relativePath,
        fileType: ext,
        fileSize: file.size,
        storageLocation,
        version,
        versionDescription,
        isZip,
        zipEntries,
        uploadedBy: req.user._id,
        uploadedByName: req.user.name,
        uploadedAt: new Date(),
      };

      repo.uploadedFiles.push(fileRecord);
      addedEntries.push(fileRecord);
    }

    repo.versions.unshift({
      version,
      description: versionDescription,
      fileCount: addedEntries.length,
      totalSize,
      uploadedBy: req.user._id,
      uploadedByName: req.user.name,
      uploadedAt: new Date(),
    });

    await repo.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'repo_uploaded',
      description: `Uploaded ${addedEntries.length} file(s) (${version}) to ${project.name} repository`,
    });

    await createAndEmitNotification({
      userIds: [project.projectManager, ...(project.teamMembers || [])].filter(
        (id) => id && id.toString() !== req.user._id.toString()
      ),
      title: 'Repository Updated',
      message: `${req.user.name} uploaded ${addedEntries.length} file(s) (${version}) to ${project.name}.`,
      type: 'repo_upload',
      relatedProject: project._id,
    });

    const updated = await Repository.findById(repo._id)
      .populate('uploadedFiles.uploadedBy', 'name email role')
      .populate('versions.uploadedBy', 'name email role');

    return res.status(201).json({
      repository: updated,
      tree: buildFolderTree(updated.uploadedFiles),
    });
  } catch (err) {
    next(err);
  }
}

async function listFiles(req, res, next) {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const repo = await getOrCreateRepo(project, req.user._id);
    return res.json({
      files: repo.uploadedFiles,
      tree: buildFolderTree(repo.uploadedFiles),
    });
  } catch (err) {
    next(err);
  }
}

async function findFileForUser(fileId, user) {
  const repo = await Repository.findOne({ 'uploadedFiles._id': fileId });
  if (!repo) return { error: { status: 404, message: 'Repository file not found.' } };

  const project = await Project.findById(repo.projectId);
  if (!project || !canAccessProject(user, project)) {
    return { error: { status: 403, message: 'You do not have permission to access this file.' } };
  }

  const fileDoc = repo.uploadedFiles.id(fileId);
  if (!fileDoc) return { error: { status: 404, message: 'File entry not found.' } };

  return { repo, project, fileDoc };
}

async function getFileContent(req, res, next) {
  try {
    const result = await findFileForUser(req.params.fileId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });

    const { fileDoc } = result;
    const ext = fileDoc.fileType.toLowerCase();

    if (fileDoc.isZip) {
      return res.json({
        file: fileDoc,
        previewable: false,
        isZip: true,
        zipEntries: fileDoc.zipEntries || [],
        content: `// ZIP Archive: ${fileDoc.originalName}\n// Entries (${(fileDoc.zipEntries || []).length}):\n` +
          (fileDoc.zipEntries || []).map((e) => `//  - ${e}`).join('\n'),
      });
    }

    if (!TEXT_PREVIEW_EXTENSIONS.has(ext)) {
      return res.json({
        file: fileDoc,
        previewable: false,
        content: '',
        message: 'Binary file preview is not supported in code editor. Use Download to view.',
      });
    }

    const safePath = resolveSafeUploadPath(fileDoc.storageLocation);
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ message: 'Source file not found on server storage.' });
    }

    const content = fs.readFileSync(safePath, 'utf8');
    return res.json({
      file: fileDoc,
      previewable: true,
      content: content.slice(0, 500000),
    });
  } catch (err) {
    next(err);
  }
}

async function downloadFile(req, res, next) {
  try {
    const result = await findFileForUser(req.params.fileId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });

    const { fileDoc } = result;
    const safePath = resolveSafeUploadPath(fileDoc.storageLocation);
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ message: 'File missing on storage.' });
    }

    return res.download(safePath, fileDoc.originalName);
  } catch (err) {
    next(err);
  }
}

async function deleteFile(req, res, next) {
  try {
    const result = await findFileForUser(req.params.fileId, req.user);
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });

    const { repo, project, fileDoc } = result;
    const isUploader = fileDoc.uploadedBy?.toString() === req.user._id.toString();
    const canDelete =
      canManageProject(req.user, project) || (req.user.role === 'Developer' && isUploader);

    if (!canDelete) {
      return res.status(403).json({ message: 'Insufficient permissions to delete this file.' });
    }

    try {
      const safePath = resolveSafeUploadPath(fileDoc.storageLocation);
      if (fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
    } catch (fsErr) {
      console.error('File cleanup error:', fsErr.message);
    }

    const deletedName = fileDoc.originalName;
    fileDoc.deleteOne();
    await repo.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'repo_deleted',
      description: `Deleted "${deletedName}" from ${project.name} repository`,
    });

    return res.json({
      message: `Deleted "${deletedName}".`,
      tree: buildFolderTree(repo.uploadedFiles),
    });
  } catch (err) {
    next(err);
  }
}

function parseGithubUrl(rawUrl) {
  const match = String(rawUrl || '')
    .trim()
    .match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (!match) return null;
  return {
    owner: match[1],
    repo: match[2].replace(/\.git$/i, ''),
  };
}

async function connectGithub(req, res, next) {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });

    const canEdit =
      canManageProject(req.user, project) ||
      (req.user.role === 'Developer' && canAccessProject(req.user, project));

    if (!canEdit) {
      return res.status(403).json({ message: 'Permission denied to link GitHub repository.' });
    }

    const { githubUrl } = req.body;
    const parsed = parseGithubUrl(githubUrl);
    if (!parsed) {
      return res.status(400).json({ message: 'Please enter a valid GitHub repository URL (e.g., https://github.com/owner/repo).' });
    }

    const repo = await getOrCreateRepo(project, req.user._id);
    repo.githubUrl = `https://github.com/${parsed.owner}/${parsed.repo}`;
    repo.githubOwner = parsed.owner;
    repo.githubRepo = parsed.repo;

    // Fetch public repository metadata and recent commits via GitHub REST API
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'ProjectHub-App',
    };

    try {
      const [repoInfoRes, commitsRes] = await Promise.all([
        axios.get(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers, timeout: 6000 }),
        axios.get(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=8`, { headers, timeout: 6000 }),
      ]);

      const info = repoInfoRes.data;
      const commits = Array.isArray(commitsRes.data)
        ? commitsRes.data.map((c) => ({
            sha: c.sha?.slice(0, 7),
            message: c.commit?.message?.split('\n')[0] || '',
            author: c.commit?.author?.name || c.author?.login || 'Unknown',
            date: c.commit?.author?.date || null,
            url: c.html_url,
          }))
        : [];

      repo.githubData = {
        fullName: info.full_name,
        description: info.description || '',
        stars: info.stargazers_count || 0,
        forks: info.forks_count || 0,
        openIssues: info.open_issues_count || 0,
        language: info.language || 'Unknown',
        defaultBranch: info.default_branch || 'main',
        visibility: info.private ? 'private' : 'public',
        htmlUrl: info.html_url,
        commits,
        syncedAt: new Date(),
        readOnlyNote: 'Read-only GitHub repository metadata and commit history integration.',
      };
    } catch (ghErr) {
      // Save link even if offline or rate-limited; clearly state sync status
      repo.githubData = {
        fullName: `${parsed.owner}/${parsed.repo}`,
        htmlUrl: repo.githubUrl,
        syncError: ghErr.response?.status === 404
          ? 'Repository not found or is private (GitHub public metadata unavailable).'
          : 'Unable to fetch live GitHub API metadata right now.',
        commits: [],
        syncedAt: new Date(),
        readOnlyNote: 'Read-only GitHub repository link.',
      };
    }

    await repo.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'repo_github_linked',
      description: `Linked GitHub repository ${repo.githubUrl} to ${project.name}`,
    });

    return res.json({ repository: repo });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getRepository,
  uploadFiles,
  listFiles,
  getFileContent,
  downloadFile,
  deleteFile,
  connectGithub,
};
