const path = require('path');
const fs = require('fs');
const Document = require('../models/Document');
const { Project } = require('../models/Project');
const { getAuthorizedProjectFilter, canAccessProject, canManageProject } = require('../middleware/auth');
const { UPLOADS_ROOT, resolveSafeUploadPath } = require('../middleware/upload');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

async function getDocuments(req, res, next) {
  try {
    const projectId = req.params.projectId;
    let query = {};

    if (projectId && projectId !== 'all') {
      const project = await Project.findById(projectId);
      if (!project) return res.status(404).json({ message: 'Project not found.' });
      if (!canAccessProject(req.user, project)) {
        return res.status(403).json({ message: 'Access denied to project documents.' });
      }
      query = { projectId };
    } else {
      const projects = await Project.find(
        getAuthorizedProjectFilter(req.user, req.activeCompanyId)
      ).select('_id');
      query = { projectId: { $in: projects.map((p) => p._id) } };
    }

    const documents = await Document.find(query)
      .populate('projectId', 'name projectId')
      .populate('uploadedBy', 'name email role')
      .sort({ uploadedAt: -1 });

    return res.json({ documents });
  } catch (err) {
    next(err);
  }
}

async function uploadDocument(req, res, next) {
  try {
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });

    const canUpload =
      canManageProject(req.user, project) ||
      (req.user.role === 'Developer' && canAccessProject(req.user, project));

    if (!canUpload) {
      return res.status(403).json({ message: 'You do not have permission to upload documents.' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Please choose a document file to upload.' });
    }

    const storageLocation = path.relative(UPLOADS_ROOT, req.file.path);
    const doc = await Document.create({
      projectId: project._id,
      fileName: req.file.filename,
      originalName: req.file.originalname,
      fileType: path.extname(req.file.originalname).toLowerCase(),
      fileSize: req.file.size,
      description: (req.body.description || '').trim(),
      storageLocation,
      uploadedBy: req.user._id,
      uploadedAt: new Date(),
    });

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'document_uploaded',
      description: `Uploaded document "${doc.originalName}" to ${project.name}`,
    });

    await createAndEmitNotification({
      userIds: [project.projectManager, ...(project.teamMembers || [])].filter(
        (id) => id && id.toString() !== req.user._id.toString()
      ),
      title: 'New Project Document',
      message: `${req.user.name} uploaded "${doc.originalName}" to ${project.name}.`,
      type: 'document_upload',
      relatedProject: project._id,
    });

    const populated = await Document.findById(doc._id)
      .populate('projectId', 'name projectId')
      .populate('uploadedBy', 'name email role');

    return res.status(201).json({ document: populated });
  } catch (err) {
    next(err);
  }
}

async function downloadDocument(req, res, next) {
  try {
    const doc = await Document.findById(req.params.docId);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });

    const project = await Project.findById(doc.projectId);
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const safePath = resolveSafeUploadPath(doc.storageLocation);
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ message: 'Document file missing on storage.' });
    }

    if (req.query.inline === 'true') {
      return res.sendFile(safePath);
    }
    return res.download(safePath, doc.originalName);
  } catch (err) {
    next(err);
  }
}

async function deleteDocument(req, res, next) {
  try {
    const doc = await Document.findById(req.params.docId);
    if (!doc) return res.status(404).json({ message: 'Document not found.' });

    const project = await Project.findById(doc.projectId);
    const isUploader = doc.uploadedBy?.toString() === req.user._id.toString();
    const canDelete = canManageProject(req.user, project) || isUploader;

    if (!canDelete) {
      return res.status(403).json({ message: 'Insufficient permissions to delete document.' });
    }

    try {
      const safePath = resolveSafeUploadPath(doc.storageLocation);
      if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
    } catch (e) {
      console.error('Document delete cleanup:', e.message);
    }

    await doc.deleteOne();
    await logActivity({
      user: req.user,
      projectId: doc.projectId,
      action: 'document_deleted',
      description: `Deleted document "${doc.originalName}"`,
    });

    return res.json({ message: 'Document deleted successfully.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDocuments,
  uploadDocument,
  downloadDocument,
  deleteDocument,
};
