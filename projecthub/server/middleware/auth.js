const jwt = require('jsonwebtoken');
const { User } = require('../models/User');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'projecthub_dev_jwt_secret_change_in_production';
}

/**
 * Verify Bearer token from Authorization header or query token (for secure downloads).
 */
async function protect(req, res, next) {
  try {
    let token = '';
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.query.token && typeof req.query.token === 'string') {
      token = req.query.token;
    }

    if (!token) {
      return res.status(401).json({ message: 'Not authorized: authentication token missing.' });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Not authorized: account unavailable.' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Not authorized: invalid or expired token.' });
  }
}

/**
 * Role-based access control middleware.
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Forbidden: requires one of the following roles: ${roles.join(', ')}.`,
      });
    }
    next();
  };
}

/**
 * MongoDB filter scoping projects visible to the authenticated user.
 */
function getAuthorizedProjectFilter(user) {
  if (!user) return { _id: null };
  if (user.role === 'Admin') return {};
  return {
    $or: [
      { projectManager: user._id },
      { teamMembers: user._id },
      { createdBy: user._id },
    ],
  };
}

/**
 * Check whether user has read access to a specific project document.
 */
function canAccessProject(user, project) {
  if (!user || !project) return false;
  if (user.role === 'Admin') return true;
  const uid = user._id.toString();
  const pmId = project.projectManager?._id
    ? project.projectManager._id.toString()
    : project.projectManager?.toString();
  const createdById = project.createdBy?._id
    ? project.createdBy._id.toString()
    : project.createdBy?.toString();
  const inTeam = (project.teamMembers || []).some((m) =>
    (m?._id ? m._id.toString() : m.toString()) === uid
  );
  return pmId === uid || createdById === uid || inTeam;
}

/**
 * Check whether user can manage (edit/assign/delete) a project.
 */
function canManageProject(user, project) {
  if (!user || !project) return false;
  return user.role === 'Admin';
}

module.exports = {
  getJwtSecret,
  protect,
  authorize,
  getAuthorizedProjectFilter,
  canAccessProject,
  canManageProject,
};
