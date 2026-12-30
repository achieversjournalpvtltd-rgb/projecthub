const path = require('path');
const fs = require('fs');
const { Task } = require('../models/Task');
const { Project } = require('../models/Project');
const { getAuthorizedProjectFilter, canAccessProject, canManageProject } = require('../middleware/auth');
const { resolveSafeUploadPath } = require('../middleware/upload');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

async function getTasks(req, res, next) {
  try {
    const {
      projectId,
      status,
      priority,
      assignedTo,
      overdue,
      dueToday,
      search = '',
      page = 1,
      limit = 100,
    } = req.query;

    const authorizedProjects = await Project.find(
      getAuthorizedProjectFilter(req.user, req.activeCompanyId)
    ).select('_id');
    const allowedProjectIds = authorizedProjects.map((p) => p._id);

    const query = {
      projectId: { $in: allowedProjectIds },
    };

    if (projectId) {
      if (!allowedProjectIds.some((id) => id.toString() === projectId)) {
        return res.status(403).json({ message: 'Not authorized to view tasks for this project.' });
      }
      query.projectId = projectId;
    }

    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (assignedTo) query.assignedTo = assignedTo;

    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ title: regex }, { description: regex }, { taskId: regex }];
    }

    if (overdue === 'true') {
      query.status = { $ne: 'Completed' };
      query.dueDate = { $lt: new Date() };
    }

    if (dueToday === 'true') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      query.dueDate = { $gte: start, $lte: end };
    }

    const skip = (Math.max(Number(page), 1) - 1) * Math.min(Number(limit), 200);
    const [tasks, total] = await Promise.all([
      Task.find(query)
        .populate('projectId', 'name projectId status')
        .populate('assignedTo', 'name email role jobTitle')
        .populate('createdBy', 'name email')
        .sort({ dueDate: 1, createdAt: -1 })
        .skip(skip)
        .limit(Math.min(Number(limit), 200)),
      Task.countDocuments(query),
    ]);

    return res.json({
      tasks,
      pagination: { total, page: Number(page), limit: Number(limit) },
    });
  } catch (err) {
    next(err);
  }
}

async function createTask(req, res, next) {
  try {
    const { title, description, projectId, assignedTo, startDate, dueDate, priority, status, progress } = req.body;

    if (!title || !projectId || !dueDate) {
      return res.status(400).json({ message: 'Task title, project, and due date are required.' });
    }

    const project = await Project.findById(projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    if (!canManageProject(req.user, project)) {
      return res.status(403).json({ message: 'Only Admin can create tasks here.' });
    }

    const task = await Task.create({
      title: title.trim(),
      description: description || '',
      projectId,
      assignedTo: assignedTo || null,
      startDate: startDate || new Date(),
      dueDate,
      priority: priority || 'Medium',
      status: status || 'To Do',
      progress: progress !== undefined ? Number(progress) : 0,
      createdBy: req.user._id,
    });

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'task_created',
      description: `Created task "${task.title}" (${task.taskId}) in ${project.name}`,
    });

    if (assignedTo && assignedTo.toString() !== req.user._id.toString()) {
      await createAndEmitNotification({
        userIds: [assignedTo],
        title: 'New Task Assigned',
        message: `You were assigned "${task.title}" in ${project.name}.`,
        type: 'task_assignment',
        relatedProject: project._id,
        relatedTask: task._id,
      });
    }

    const populated = await Task.findById(task._id)
      .populate('projectId', 'name projectId status')
      .populate('assignedTo', 'name email role jobTitle');

    return res.status(201).json({ task: populated });
  } catch (err) {
    next(err);
  }
}

async function updateTask(req, res, next) {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const project = await Project.findById(task.projectId);
    if (!project) return res.status(404).json({ message: 'Related project not found.' });

    const isManager = canManageProject(req.user, project);
    const isAssignedDev =
      req.user.role === 'Developer' &&
      canAccessProject(req.user, project) &&
      (!task.assignedTo || task.assignedTo.toString() === req.user._id.toString());

    if (!isManager && !isAssignedDev) {
      return res.status(403).json({ message: 'You do not have permission to update this task.' });
    }

    const prevStatus = task.status;
    const prevAssignee = task.assignedTo ? task.assignedTo.toString() : null;

    if (isManager) {
      if (req.body.title !== undefined) task.title = req.body.title.trim();
      if (req.body.description !== undefined) task.description = req.body.description;
      if (req.body.assignedTo !== undefined) task.assignedTo = req.body.assignedTo || null;
      if (req.body.startDate !== undefined) task.startDate = req.body.startDate;
      if (req.body.dueDate !== undefined) task.dueDate = req.body.dueDate;
      if (req.body.priority !== undefined) task.priority = req.body.priority;
    }

    if (req.body.status !== undefined) task.status = req.body.status;
    if (req.body.progress !== undefined) {
      task.progress = Math.max(0, Math.min(100, Number(req.body.progress)));
    }
    if (task.status === 'Completed') task.progress = 100;

    await task.save();

    if (task.status !== prevStatus) {
      await logActivity({
        user: req.user,
        projectId: project._id,
        action: 'task_status_changed',
        description: `Moved task "${task.title}" from ${prevStatus} to ${task.status}`,
      });

      if (task.status === 'Completed') {
        await createAndEmitNotification({
          userIds: [project.projectManager, task.createdBy].filter(
            (id) => id && id.toString() !== req.user._id.toString()
          ),
          title: 'Task Completed',
          message: `${req.user.name} completed "${task.title}" in ${project.name}.`,
          type: 'task_completed',
          relatedProject: project._id,
          relatedTask: task._id,
        });
      }
    } else {
      await logActivity({
        user: req.user,
        projectId: project._id,
        action: 'task_updated',
        description: `Updated task "${task.title}"`,
      });
    }

    if (
      task.assignedTo &&
      task.assignedTo.toString() !== prevAssignee &&
      task.assignedTo.toString() !== req.user._id.toString()
    ) {
      await createAndEmitNotification({
        userIds: [task.assignedTo],
        title: 'Task Assigned to You',
        message: `You were assigned "${task.title}" in ${project.name}.`,
        type: 'task_assignment',
        relatedProject: project._id,
        relatedTask: task._id,
      });
    }

    const populated = await Task.findById(task._id)
      .populate('projectId', 'name projectId status')
      .populate('assignedTo', 'name email role jobTitle');

    return res.json({ task: populated });
  } catch (err) {
    next(err);
  }
}

async function addComment(req, res, next) {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const project = await Project.findById(task.projectId);
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'You do not have permission to comment on this task.' });
    }

    if (!req.body.text?.trim()) {
      return res.status(400).json({ message: 'Comment text is required.' });
    }

    task.comments.push({
      user: req.user._id,
      userName: req.user.name,
      text: req.body.text.trim(),
    });
    await task.save();

    await createAndEmitNotification({
      userIds: [task.assignedTo, project.projectManager].filter(
        (id) => id && id.toString() !== req.user._id.toString()
      ),
      title: 'New Task Comment',
      message: `${req.user.name} commented on "${task.title}".`,
      type: 'comment',
      relatedProject: project._id,
      relatedTask: task._id,
    });

    const populated = await Task.findById(task._id)
      .populate('projectId', 'name projectId status')
      .populate('assignedTo', 'name email role jobTitle');

    return res.status(201).json({ task: populated });
  } catch (err) {
    next(err);
  }
}

async function uploadTaskAttachment(req, res, next) {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const project = await Project.findById(task.projectId);
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'Permission denied to attach files.' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No attachment file uploaded.' });
    }

    const relativeStorage = path.relative(
      path.resolve(__dirname, '../uploads'),
      req.file.path
    );

    task.attachments.push({
      fileName: req.file.filename,
      originalName: req.file.originalname,
      fileType: path.extname(req.file.originalname).toLowerCase(),
      fileSize: req.file.size,
      storageLocation: relativeStorage,
      uploadedBy: req.user._id,
    });

    await task.save();
    return res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
}

async function downloadTaskAttachment(req, res, next) {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const project = await Project.findById(task.projectId);
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({ message: 'Permission denied.' });
    }

    const att = task.attachments.id(req.params.attachmentId);
    if (!att) return res.status(404).json({ message: 'Attachment not found.' });

    const fullPath = resolveSafeUploadPath(att.storageLocation);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Attachment file missing on storage.' });
    }

    return res.download(fullPath, att.originalName);
  } catch (err) {
    next(err);
  }
}

async function deleteTask(req, res, next) {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const project = await Project.findById(task.projectId);
    if (!canManageProject(req.user, project)) {
      return res.status(403).json({ message: 'Only Admin can delete tasks.' });
    }

    await task.deleteOne();
    await logActivity({
      user: req.user,
      projectId: task.projectId,
      action: 'task_deleted',
      description: `Deleted task "${task.title}" (${task.taskId})`,
    });

    return res.json({ message: 'Task deleted successfully.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTasks,
  createTask,
  updateTask,
  addComment,
  uploadTaskAttachment,
  downloadTaskAttachment,
  deleteTask,
};
