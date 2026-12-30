const { Project } = require('../models/Project');
const { Task, TASK_STATUSES } = require('../models/Task');
const { User } = require('../models/User');
const Activity = require('../models/Activity');
const { getAuthorizedProjectFilter } = require('../middleware/auth');

async function getScopedData(user, activeCompanyId = null) {
  const projectFilter = getAuthorizedProjectFilter(user, activeCompanyId);
  const projects = await Project.find(projectFilter)
    .populate('projectManager', 'name email role')
    .populate('teamMembers', 'name email role')
    .sort({ createdAt: -1 });

  const projectIds = projects.map((p) => p._id);
  const tasks = await Task.find({ projectId: { $in: projectIds } })
    .populate('projectId', 'name projectId')
    .populate('assignedTo', 'name email role')
    .sort({ dueDate: 1 });

  return { projects, projectIds, tasks };
}

function isProjectDelayed(p) {
  const now = new Date();
  if (p.status === 'Completed') {
    return Boolean(p.actualEndDate && p.expectedEndDate && new Date(p.actualEndDate) > new Date(p.expectedEndDate));
  }
  return Boolean(p.expectedEndDate && now > new Date(p.expectedEndDate));
}

function getDelayedDays(p) {
  if (!p.expectedEndDate) return 0;
  const compare = p.status === 'Completed' && p.actualEndDate ? new Date(p.actualEndDate) : new Date();
  const diff = compare.getTime() - new Date(p.expectedEndDate).getTime();
  return diff > 0 ? Math.ceil(diff / 86400000) : 0;
}

async function getDashboardReport(req, res, next) {
  try {
    const [{ projects, projectIds, tasks }, totalTeamMembers, recentActivities] = await Promise.all([
      getScopedData(req.user, req.activeCompanyId),
      User.countDocuments({ isActive: true }),
      Activity.find({
        $or: [{ projectId: { $in: [] } }],
      }).limit(0),
    ]);

    const scopedActivities = await Activity.find(
      req.user.role === 'Admin'
        ? {}
        : { $or: [{ projectId: { $in: projectIds } }, { userId: req.user._id }] }
    )
      .populate('projectId', 'name projectId')
      .sort({ timestamp: -1 })
      .limit(10);

    const now = new Date();
    const totalProjects = projects.length;
    const activeProjects = projects.filter((p) => p.status === 'In Progress').length;
    const completedProjects = projects.filter((p) => p.status === 'Completed').length;
    const pendingProjects = projects.filter((p) =>
      ['Not Started', 'Planning', 'On Hold'].includes(p.status)
    ).length;
    const overdueProjects = projects.filter((p) => isProjectDelayed(p) && p.status !== 'Completed').length;

    const projectCompletionChart = projects.slice(0, 8).map((p) => ({
      name: p.name.length > 16 ? `${p.name.slice(0, 16)}…` : p.name,
      fullName: p.name,
      progress: p.progress || 0,
      status: p.status,
    }));

    // Monthly activity across the past 6 months
    const months = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        month: d.toLocaleString('en-US', { month: 'short' }),
        projects: 0,
        tasksCompleted: 0,
      });
    }

    projects.forEach((p) => {
      const d = new Date(p.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const slot = months.find((m) => m.key === key);
      if (slot) slot.projects += 1;
    });

    tasks.forEach((t) => {
      if (t.status === 'Completed') {
        const d = new Date(t.updatedAt || t.createdAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const slot = months.find((m) => m.key === key);
        if (slot) slot.tasksCompleted += 1;
      }
    });

    const taskStatusDistribution = TASK_STATUSES.map((status) => ({
      name: status,
      value: tasks.filter((t) => t.status === status).length,
    }));

    // Team performance chart
    const devMap = new Map();
    tasks.forEach((t) => {
      if (!t.assignedTo) return;
      const key = t.assignedTo._id.toString();
      if (!devMap.has(key)) {
        devMap.set(key, {
          name: t.assignedTo.name.split(' ')[0],
          fullName: t.assignedTo.name,
          completed: 0,
          active: 0,
        });
      }
      const entry = devMap.get(key);
      if (t.status === 'Completed') entry.completed += 1;
      else entry.active += 1;
    });

    const upcomingDeadlines = [
      ...projects
        .filter((p) => p.status !== 'Completed' && p.expectedEndDate)
        .map((p) => ({
          type: 'Project',
          _id: p._id,
          code: p.projectId,
          title: p.name,
          dueDate: p.expectedEndDate,
          priority: p.priority,
          status: p.status,
          isOverdue: isProjectDelayed(p),
        })),
      ...tasks
        .filter((t) => t.status !== 'Completed' && t.dueDate)
        .map((t) => ({
          type: 'Task',
          _id: t._id,
          code: t.taskId,
          title: t.title,
          projectName: t.projectId?.name,
          dueDate: t.dueDate,
          priority: t.priority,
          status: t.status,
          isOverdue: new Date(t.dueDate) < now,
        })),
    ]
      .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
      .slice(0, 8);

    const pendingTasks = tasks.filter((t) => t.status !== 'Completed').slice(0, 8);

    return res.json({
      summary: {
        totalProjects,
        activeProjects,
        completedProjects,
        pendingProjects,
        overdueProjects,
        totalTeamMembers,
        totalTasks: tasks.length,
        completedTasks: tasks.filter((t) => t.status === 'Completed').length,
      },
      charts: {
        projectCompletionChart,
        monthlyProjectActivity: months,
        taskStatusDistribution,
        teamPerformanceChart: Array.from(devMap.values()).slice(0, 8),
      },
      recentActivities: scopedActivities,
      recentProjects: projects.slice(0, 5).map((p) => ({
        ...p.toObject({ virtuals: true }),
        delayedDays: getDelayedDays(p),
        isDelayed: isProjectDelayed(p),
      })),
      upcomingDeadlines,
      pendingTasks,
    });
  } catch (err) {
    next(err);
  }
}

async function getProjectsReport(req, res, next) {
  try {
    const { projects } = await getScopedData(req.user, req.activeCompanyId);

    const reportRows = projects.map((p) => {
      const start = p.startDate ? new Date(p.startDate) : new Date();
      const expected = p.expectedEndDate ? new Date(p.expectedEndDate) : new Date();
      const actual = p.actualEndDate ? new Date(p.actualEndDate) : null;
      const plannedDays = Math.max(1, Math.ceil((expected - start) / 86400000));
      const actualDays = actual ? Math.max(1, Math.ceil((actual - start) / 86400000)) : Math.max(1, Math.ceil((Date.now() - start) / 86400000));

      return {
        _id: p._id,
        projectId: p.projectId,
        name: p.name,
        category: p.category,
        status: p.status,
        priority: p.priority,
        progress: p.progress,
        manager: p.projectManager?.name || 'Unassigned',
        startDate: p.startDate,
        expectedEndDate: p.expectedEndDate,
        actualEndDate: p.actualEndDate,
        isDelayed: isProjectDelayed(p),
        delayedDays: getDelayedDays(p),
        plannedDays,
        actualDays,
      };
    });

    const delayedProjects = reportRows.filter((r) => r.isDelayed);
    const completedProjects = reportRows.filter((r) => r.status === 'Completed');

    return res.json({
      projects: reportRows,
      delayedProjects,
      completedProjects,
      averageProgress:
        reportRows.length > 0
          ? Math.round(reportRows.reduce((a, b) => a + (b.progress || 0), 0) / reportRows.length)
          : 0,
    });
  } catch (err) {
    next(err);
  }
}

async function getTasksReport(req, res, next) {
  try {
    const { tasks } = await getScopedData(req.user, req.activeCompanyId);
    const now = new Date();

    const byStatus = TASK_STATUSES.map((status) => ({
      status,
      count: tasks.filter((t) => t.status === status).length,
    }));

    const byPriority = ['Low', 'Medium', 'High', 'Critical'].map((priority) => ({
      priority,
      count: tasks.filter((t) => t.priority === priority).length,
    }));

    const overdueTasks = tasks.filter(
      (t) => t.status !== 'Completed' && t.dueDate && new Date(t.dueDate) < now
    );

    return res.json({
      total: tasks.length,
      completed: tasks.filter((t) => t.status === 'Completed').length,
      overdueCount: overdueTasks.length,
      byStatus,
      byPriority,
      tasks,
    });
  } catch (err) {
    next(err);
  }
}

async function getTeamReport(req, res, next) {
  try {
    const { tasks, projects } = await getScopedData(req.user, req.activeCompanyId);
    const users = await User.find({ isActive: true }).select('-password');
    const now = new Date();

    const workload = users.map((u) => {
      const uid = u._id.toString();
      const userTasks = tasks.filter((t) => t.assignedTo?._id?.toString() === uid);
      const completed = userTasks.filter((t) => t.status === 'Completed').length;
      const inProgress = userTasks.filter((t) => t.status === 'In Progress').length;
      const overdue = userTasks.filter(
        (t) => t.status !== 'Completed' && t.dueDate && new Date(t.dueDate) < now
      ).length;
      const projectCount = projects.filter(
        (p) =>
          p.projectManager?._id?.toString() === uid ||
          (p.teamMembers || []).some((m) => m._id?.toString() === uid)
      ).length;

      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        projectCount,
        totalTasks: userTasks.length,
        completed,
        inProgress,
        overdue,
        completionRate: userTasks.length > 0 ? Math.round((completed / userTasks.length) * 100) : 0,
      };
    });

    return res.json({ workload });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboardReport,
  getProjectsReport,
  getTasksReport,
  getTeamReport,
};
