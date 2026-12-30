const { User, USER_ROLES } = require('../models/User');
const { Project } = require('../models/Project');
const { Task } = require('../models/Task');
const { getAuthorizedProjectFilter } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

async function getTeamMembers(req, res, next) {
  try {
    const targetCompanyId = req.activeCompanyId || req.user.companyId || null;
    if (!targetCompanyId) {
      return res.json({ members: [] });
    }
    const users = await User.find({ isActive: true, companyId: targetCompanyId })
      .select('-password')
      .sort({ createdAt: -1 });
    const authorizedProjects = await Project.find(
      getAuthorizedProjectFilter(req.user, targetCompanyId)
    ).select('_id name projectId projectManager teamMembers status');
    const projectIds = authorizedProjects.map((p) => p._id);
    const tasks = await Task.find({ projectId: { $in: projectIds } }).select(
      'assignedTo status dueDate projectId'
    );

    const now = new Date();
    const members = users.map((u) => {
      const uid = u._id.toString();
      const memberProjects = authorizedProjects.filter(
        (p) =>
          p.projectManager?.toString() === uid ||
          (p.teamMembers || []).some((m) => m.toString() === uid)
      );
      const memberTasks = tasks.filter((t) => t.assignedTo?.toString() === uid);
      const completedTasks = memberTasks.filter((t) => t.status === 'Completed').length;
      const pendingTasks = memberTasks.filter((t) => t.status !== 'Completed').length;
      const overdueTasks = memberTasks.filter(
        (t) => t.status !== 'Completed' && t.dueDate && new Date(t.dueDate) < now
      ).length;
      const completionRate =
        memberTasks.length > 0 ? Math.round((completedTasks / memberTasks.length) * 100) : 0;

      return {
        ...u.toObject(),
        assignedProjectsCount: memberProjects.length,
        assignedProjects: memberProjects.map((p) => ({
          _id: p._id,
          name: p.name,
          projectId: p.projectId,
          status: p.status,
        })),
        totalTasks: memberTasks.length,
        completedTasks,
        pendingTasks,
        overdueTasks,
        completionRate,
      };
    });

    return res.json({ members });
  } catch (err) {
    next(err);
  }
}

async function createTeamMember(req, res, next) {
  try {
    const { name, email, password, role, jobTitle, department, projectIds = [] } = req.body;
    if (!name || !email) {
      return res.status(400).json({ message: 'Name and email are required.' });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ message: 'A team member with this email already exists.' });
    }

    let targetRole = role && USER_ROLES.includes(role) ? role : 'Employee';
    if (req.user.role !== 'Admin' && req.user.role !== 'Super Admin') {
      targetRole = 'Employee';
    }
    if (targetRole === 'Super Admin' && req.user.role !== 'Super Admin') {
      targetRole = 'Employee';
    }

    const member = await User.create({
      companyId: req.activeCompanyId || req.user.companyId || null,
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: password && password.length >= 6 ? password : 'Password@123',
      role: targetRole,
      jobTitle: (jobTitle || '').trim() || 'Employee',
      department: (department || '').trim() || 'General',
      monthlySalary: Number(req.body.monthlySalary) || 0,
      invitedBy: req.user._id,
    });

    if (Array.isArray(projectIds) && projectIds.length > 0) {
      await Project.updateMany(
        { _id: { $in: projectIds } },
        { $addToSet: { teamMembers: member._id } }
      );
      await createAndEmitNotification({
        userIds: [member._id],
        title: 'Welcome to ProjectHub',
        message: `You were invited by ${req.user.name} as ${targetRole} and assigned to ${projectIds.length} project(s).`,
        type: 'team',
      });
    }

    await logActivity({
      user: req.user,
      action: 'team_member_added',
      description: `Added team member ${member.name} (${member.role})`,
    });

    const sanitized = await User.findById(member._id).select('-password');
    return res.status(201).json({ member: sanitized });
  } catch (err) {
    next(err);
  }
}

async function updateTeamMember(req, res, next) {
  try {
    const member = await User.findById(req.params.id);
    if (!member) return res.status(404).json({ message: 'Team member not found.' });

    const { name, role, jobTitle, department, isActive, projectIds } = req.body;

    if (name) member.name = name.trim();
    if (jobTitle !== undefined) member.jobTitle = jobTitle.trim();
    if (department !== undefined) member.department = department.trim();

    if (role && USER_ROLES.includes(role)) {
      if (req.user.role !== 'Admin') {
        return res.status(403).json({ message: 'Only Admin can change user roles.' });
      }
      member.role = role;
    }

    if (isActive !== undefined && req.user.role === 'Admin') {
      member.isActive = Boolean(isActive);
    }

    await member.save();

    if (Array.isArray(projectIds)) {
      // Assign member to selected projects
      await Project.updateMany(
        { _id: { $in: projectIds } },
        { $addToSet: { teamMembers: member._id } }
      );
    }

    await logActivity({
      user: req.user,
      action: 'team_assigned',
      description: `Updated profile/assignments for ${member.name}`,
    });

    const sanitized = await User.findById(member._id).select('-password');
    return res.json({ member: sanitized });
  } catch (err) {
    next(err);
  }
}

async function deleteTeamMember(req, res, next) {
  try {
    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot delete your own account.' });
    }
    const member = await User.findById(req.params.id);
    if (!member) return res.status(404).json({ message: 'User not found.' });

    await member.deleteOne();
    await logActivity({
      user: req.user,
      action: 'team_member_removed',
      description: `Removed user ${member.name} (${member.email})`,
    });

    return res.json({ message: `Removed user ${member.name}.` });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTeamMembers,
  createTeamMember,
  updateTeamMember,
  deleteTeamMember,
};
