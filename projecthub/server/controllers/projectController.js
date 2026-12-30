const { Project, buildDefaultStages } = require('../models/Project');
const { Company } = require('../models/Company');
const { Task } = require('../models/Task');
const Repository = require('../models/Repository');
const Document = require('../models/Document');
const { getAuthorizedProjectFilter, canAccessProject, canManageProject } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification, emitProjectUpdate } = require('../socket/socketHandler');

function enrichProject(projectDoc) {
  const obj = projectDoc.toObject ? projectDoc.toObject({ virtuals: true }) : { ...projectDoc };
  const now = new Date();
  const delayedStages = (obj.stages || []).filter((s) => {
    if (s.status === 'Delayed') return true;
    if (s.status !== 'Completed' && s.expectedEndDate && new Date(s.expectedEndDate) < now) return true;
    return false;
  });
  return {
    ...obj,
    delayedStagesCount: delayedStages.length,
    delayedStageNames: delayedStages.map((s) => s.name),
  };
}

async function getProjects(req, res, next) {
  try {
    const {
      search = '',
      status,
      priority,
      category,
      projectType,
      delayed,
      page = 1,
      limit = 50,
    } = req.query;

    const baseFilter = getAuthorizedProjectFilter(req.user, req.activeCompanyId);
    const andClauses = [baseFilter];

    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      andClauses.push({
        $or: [{ name: regex }, { projectId: regex }, { description: regex }, { category: regex }],
      });
    }
    if (status) andClauses.push({ status });
    if (priority) andClauses.push({ priority });
    if (category) andClauses.push({ category });
    if (projectType) andClauses.push({ projectType });

    const finalQuery = andClauses.length > 1 ? { $and: andClauses } : andClauses[0];
    const skip = (Math.max(Number(page), 1) - 1) * Math.min(Number(limit), 100);

    const [projects, total] = await Promise.all([
      Project.find(finalQuery)
        .populate('projectManager', 'name email role jobTitle')
        .populate('teamMembers', 'name email role jobTitle')
        .populate('stages.assignedTo', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Math.min(Number(limit), 100)),
      Project.countDocuments(finalQuery),
    ]);

    let enriched = projects.map(enrichProject);
    if (delayed === 'true') {
      enriched = enriched.filter((p) => p.isDelayed);
    }

    return res.json({
      projects: enriched,
      pagination: {
        total: delayed === 'true' ? enriched.length : total,
        page: Number(page),
        limit: Number(limit),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function createProject(req, res, next) {
  try {
    const {
      name,
      description,
      objectives,
      category,
      projectType,
      clientName,
      totalBudget,
      technologies,
      startDate,
      expectedEndDate,
      actualEndDate,
      projectManager,
      teamMembers = [],
      priority,
      status,
      quotation,
    } = req.body;

    if (!name || !description || !startDate || !expectedEndDate) {
      return res.status(400).json({
        message: 'Project name, description, start date, and expected completion date are required.',
      });
    }

    const managerId = projectManager || req.user._id;

    const techArray = Array.isArray(technologies)
      ? technologies.map((t) => String(t).trim()).filter(Boolean)
      : typeof technologies === 'string'
      ? technologies.split(',').map((t) => t.trim()).filter(Boolean)
      : [];

    const uniqueMembers = [...new Set([...(Array.isArray(teamMembers) ? teamMembers : []), managerId.toString()])];
    const targetCompanyId = req.body.companyId || req.activeCompanyId || req.user.companyId || null;
    let customStageNames = null;
    if (targetCompanyId) {
      const company = await Company.findById(targetCompanyId).select('workflowStages');
      if (company && Array.isArray(company.workflowStages) && company.workflowStages.length > 0) {
        customStageNames = company.workflowStages;
      }
    }

    const project = await Project.create({
      companyId: targetCompanyId,
      name: name.trim(),
      description: description.trim(),
      objectives: objectives || '',
      category: category || 'Web Application',
      projectType: projectType || 'Project',
      clientName: (clientName || '').trim(),
      totalBudget: Number(totalBudget) || Number(quotation?.amount) || 0,
      technologies: techArray,
      startDate,
      expectedEndDate,
      actualEndDate: actualEndDate || null,
      projectManager: managerId,
      teamMembers: uniqueMembers,
      priority: priority || 'Medium',
      status: status || 'Planning',
      quotation: {
        amount: quotation?.amount ? Number(quotation.amount) : 0,
        currency: quotation?.currency || 'INR',
        status: quotation?.status || 'Draft',
        validUntil: quotation?.validUntil || null,
        referenceId: quotation?.referenceId || `QT-${Date.now().toString().slice(-6)}`,
        zohoEstimateId: quotation?.zohoEstimateId || '',
        source: quotation?.source || 'Manual',
        notes: quotation?.notes || '',
      },
      stages: buildDefaultStages(startDate, expectedEndDate, managerId, customStageNames),
      createdBy: req.user._id,
    });

    // Initialize dedicated source code repository for this project
    await Repository.create({
      projectId: project._id,
      repositoryName: `${project.name} Repository`,
      storageLocation: `repositories/${project._id}`,
      uploadedBy: req.user._id,
    });

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'project_created',
      description: `Created project "${project.name}" (${project.projectId})`,
    });

    await createAndEmitNotification({
      userIds: uniqueMembers.filter((id) => id !== req.user._id.toString()),
      title: 'New Project Assignment',
      message: `You have been assigned to project "${project.name}" (${project.projectId}).`,
      type: 'project_assignment',
      relatedProject: project._id,
    });

    const populated = await Project.findById(project._id)
      .populate('projectManager', 'name email role jobTitle')
      .populate('teamMembers', 'name email role jobTitle')
      .populate('stages.assignedTo', 'name email role');

    return res.status(201).json({ project: enrichProject(populated) });
  } catch (err) {
    next(err);
  }
}

async function getProjectById(req, res, next) {
  try {
    const project = await Project.findById(req.params.id)
      .populate('projectManager', 'name email role jobTitle')
      .populate('teamMembers', 'name email role jobTitle')
      .populate('stages.assignedTo', 'name email role');

    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'You do not have permission to view this project.' });
    }

    const tasksCount = await Task.countDocuments({ projectId: project._id });
    const completedTasksCount = await Task.countDocuments({ projectId: project._id, status: 'Completed' });

    return res.json({
      project: {
        ...enrichProject(project),
        tasksCount,
        completedTasksCount,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateProject(req, res, next) {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    if (!canManageProject(req.user, project)) {
      return res.status(403).json({ message: 'You do not have permission to update this project.' });
    }

    const prevStatus = project.status;
    const prevMembers = new Set((project.teamMembers || []).map((m) => m.toString()));

    const updatableFields = [
      'name',
      'description',
      'objectives',
      'category',
      'projectType',
      'clientName',
      'totalBudget',
      'startDate',
      'expectedEndDate',
      'actualEndDate',
      'priority',
      'status',
    ];

    updatableFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        project[field] = req.body[field];
      }
    });

    if (req.body.technologies !== undefined) {
      project.technologies = Array.isArray(req.body.technologies)
        ? req.body.technologies.map((t) => String(t).trim()).filter(Boolean)
        : String(req.body.technologies)
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
    }

    if (req.body.quotation && typeof req.body.quotation === 'object') {
      project.quotation = {
        amount:
          req.body.quotation.amount !== undefined
            ? Number(req.body.quotation.amount) || 0
            : project.quotation?.amount || 0,
        currency: req.body.quotation.currency || project.quotation?.currency || 'USD',
        status: req.body.quotation.status || project.quotation?.status || 'Draft',
        validUntil:
          req.body.quotation.validUntil !== undefined
            ? req.body.quotation.validUntil || null
            : project.quotation?.validUntil || null,
        referenceId:
          req.body.quotation.referenceId !== undefined
            ? req.body.quotation.referenceId
            : project.quotation?.referenceId || '',
        notes:
          req.body.quotation.notes !== undefined
            ? req.body.quotation.notes
            : project.quotation?.notes || '',
      };
    }

    if (req.body.projectManager && req.user.role === 'Admin') {
      project.projectManager = req.body.projectManager;
      const mergedSet = new Set((project.teamMembers || []).map((id) => id.toString()));
      mergedSet.add(req.body.projectManager.toString());
      project.teamMembers = Array.from(mergedSet);
    }

    if (Array.isArray(req.body.teamMembers)) {
      const merged = new Set(req.body.teamMembers.map((id) => id.toString()));
      if (project.projectManager) merged.add(project.projectManager.toString());
      project.teamMembers = Array.from(merged);
    }

    await project.save();

    const newlyAdded = (project.teamMembers || [])
      .map((id) => id.toString())
      .filter((id) => !prevMembers.has(id) && id !== req.user._id.toString());

    if (newlyAdded.length > 0) {
      await createAndEmitNotification({
        userIds: newlyAdded,
        title: 'Added to Project Team',
        message: `You were added to "${project.name}".`,
        type: 'project_assignment',
        relatedProject: project._id,
      });
      await logActivity({
        user: req.user,
        projectId: project._id,
        action: 'team_assigned',
        description: `Updated team members on "${project.name}"`,
      });
    }

    const actionType =
      project.status === 'Completed' && prevStatus !== 'Completed'
        ? 'project_completed'
        : 'project_updated';

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: actionType,
      description:
        actionType === 'project_completed'
          ? `Marked project "${project.name}" as Completed`
          : `Updated project details for "${project.name}"`,
    });

    const populated = await Project.findById(project._id)
      .populate('projectManager', 'name email role jobTitle')
      .populate('teamMembers', 'name email role jobTitle')
      .populate('stages.assignedTo', 'name email role');

    emitProjectUpdate(project._id, 'project:updated', { projectId: project._id });
    return res.json({ project: enrichProject(populated) });
  } catch (err) {
    next(err);
  }
}

async function updateStage(req, res, next) {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }

    const canEdit =
      canManageProject(req.user, project) ||
      (req.user.role === 'Developer' && canAccessProject(req.user, project));

    if (!canEdit) {
      return res.status(403).json({ message: 'You do not have permission to update project stages.' });
    }

    const stage = project.stages.id(req.params.stageId);
    if (!stage) {
      return res.status(404).json({ message: 'Lifecycle stage not found.' });
    }

    const { status, startDate, expectedEndDate, completionDate, assignedTo, progress, notes } = req.body;

    if (status) stage.status = status;
    if (startDate !== undefined) stage.startDate = startDate || null;
    if (expectedEndDate !== undefined) stage.expectedEndDate = expectedEndDate || null;
    if (completionDate !== undefined) stage.completionDate = completionDate || null;
    if (assignedTo !== undefined && canManageProject(req.user, project)) {
      stage.assignedTo = assignedTo || null;
    }
    if (progress !== undefined) {
      stage.progress = Math.max(0, Math.min(100, Number(progress)));
    }
    if (notes !== undefined) stage.notes = notes;

    if (stage.status === 'Completed') {
      stage.progress = 100;
      if (!stage.completionDate) stage.completionDate = new Date();
    } else if (stage.status === 'Not Started' && progress === undefined) {
      stage.progress = 0;
    }

    await project.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'stage_updated',
      description: `Updated stage "${stage.name}" (${stage.status}, ${stage.progress}%) on "${project.name}"`,
    });

    await createAndEmitNotification({
      userIds: (project.teamMembers || []).filter((id) => id.toString() !== req.user._id.toString()),
      title: 'Project Stage Updated',
      message: `${req.user.name} updated "${stage.name}" to ${stage.status} in ${project.name}.`,
      type: 'stage_update',
      relatedProject: project._id,
    });

    const populated = await Project.findById(project._id)
      .populate('projectManager', 'name email role jobTitle')
      .populate('teamMembers', 'name email role jobTitle')
      .populate('stages.assignedTo', 'name email role');

    emitProjectUpdate(project._id, 'project:stageUpdated', { projectId: project._id, stageId: stage._id });
    return res.json({ project: enrichProject(populated) });
  } catch (err) {
    next(err);
  }
}

async function addProjectNote(req, res, next) {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'Permission denied to add notes.' });
    }
    if (!req.body.text?.trim()) {
      return res.status(400).json({ message: 'Note text is required.' });
    }

    project.notes.unshift({
      text: req.body.text.trim(),
      author: req.user._id,
      authorName: req.user.name,
    });
    await project.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'project_updated',
      description: `Added project note to "${project.name}"`,
    });

    const populated = await Project.findById(project._id)
      .populate('projectManager', 'name email role jobTitle')
      .populate('teamMembers', 'name email role jobTitle')
      .populate('stages.assignedTo', 'name email role');

    return res.status(201).json({ project: enrichProject(populated) });
  } catch (err) {
    next(err);
  }
}

async function deleteProject(req, res, next) {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }

    // Soft-delete into Recycle Bin (preserving history)
    project.isDeleted = true;
    project.deletedAt = new Date();
    project.deletedBy = req.user._id;
    project.cancellationReason = (req.body?.reason || req.query?.reason || '').trim();
    await project.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'project_deleted',
      description: `Moved project "${project.name}" (${project.projectId}) to Recycle Bin`,
    });

    return res.json({ message: `Project "${project.name}" moved to Recycle Bin.` });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProjects,
  createProject,
  getProjectById,
  updateProject,
  updateStage,
  addProjectNote,
  deleteProject,
};
