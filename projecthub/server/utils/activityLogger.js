const Activity = require('../models/Activity');

/**
 * Record an audit log entry for authorized actions.
 */
async function logActivity({ user, projectId = null, action, description }) {
  try {
    if (!user) return null;
    return await Activity.create({
      userId: user._id,
      userName: user.name || 'System',
      projectId,
      action,
      description,
      timestamp: new Date(),
    });
  } catch (err) {
    console.error('Activity log error:', err.message);
    return null;
  }
}

module.exports = { logActivity };
