const Activity = require('../models/Activity');
const { Project } = require('../models/Project');
const { getAuthorizedProjectFilter } = require('../middleware/auth');

async function getActivities(req, res, next) {
  try {
    const { projectId, action, page = 1, limit = 50 } = req.query;

    const projects = await Project.find(
      getAuthorizedProjectFilter(req.user, req.activeCompanyId)
    ).select('_id');
    const allowedIds = projects.map((p) => p._id);

    let query = {};
    if (req.user.role === 'Super Admin' || req.user.role === 'Admin') {
      query = { projectId: { $in: allowedIds } };
    } else {
      query = {
        $or: [{ projectId: { $in: allowedIds } }, { userId: req.user._id }],
      };
    }

    if (projectId) query.projectId = projectId;
    if (action) query.action = action;

    const skip = (Math.max(Number(page), 1) - 1) * Math.min(Number(limit), 100);
    const [activities, total] = await Promise.all([
      Activity.find(query)
        .populate('projectId', 'name projectId')
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(Math.min(Number(limit), 100)),
      Activity.countDocuments(query),
    ]);

    return res.json({
      activities,
      pagination: { total, page: Number(page), limit: Number(limit) },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getActivities };
