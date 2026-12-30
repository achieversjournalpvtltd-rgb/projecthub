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
    // Active tenant scope: Super Admin can switch via x-company-id header; everyone else is pinned to their companyId
    const headerCompanyId = req.headers['x-company-id'];
    if (user.role === 'Super Admin') {
      req.activeCompanyId =
        headerCompanyId && headerCompanyId !== 'all' && headerCompanyId !== 'null'
          ? headerCompanyId
          : user.companyId || null;
    } else {
      req.activeCompanyId = user.companyId || null;
    }
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Not authorized: invalid or expired token.' });
  }
}

/**
 * Role-based access control middleware.
 * Super Admin always passes Admin-level checks as platform owner.
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Not authorized.' });
    }
    if (req.user.role === 'Super Admin' || roles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({
      message: `Forbidden: requires one of the following roles: ${roles.join(', ')}.`,
    });
  };
}

/**
 * Check whether user has a specific granular permission flag.
 */
function hasPermission(user, permKey) {
  if (!user) return false;
  if (user.role === 'Super Admin' || user.role === 'Admin') return true;
  return Boolean(user.permissions && user.permissions[permKey]);
}

function authorizePermission(permKey) {
  return (req, res, next) => {
    if (hasPermission(req.user, permKey)) return next();
    return res.status(403).json({
      message: `Forbidden: missing '${permKey}' permission.`,
    });
  };
}

/**
 * MongoDB filter scoping projects visible to the authenticated user.
 */
function getAuthorizedProjectFilter(user, activeCompanyId = null, includeDeleted = false) {
  if (!user) return { _id: null };
  const base = includeDeleted ? {} : { isDeleted: { $ne: true } };

  if (user.role === 'Super Admin') {
    if (activeCompanyId) {
      base.companyId = activeCompanyId;
      return base;
    }
    // Strict company isolation: no common mixed data when no company is selected
    return { _id: null };
  }

  if (user.companyId) {
    base.companyId = user.companyId;
  } else {
    // Non-super-admin without a company cannot see other companies' data
    return { _id: null };
  }

  if (user.role === 'Admin') return base;
  return {
    ...base,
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
  if (user.role === 'Super Admin') return true;
  if (user.companyId && project.companyId && user.companyId.toString() !== project.companyId.toString()) {
    return false;
  }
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
  if (user.role === 'Super Admin') return true;
  if (user.companyId && project.companyId && user.companyId.toString() !== project.companyId.toString()) {
    return false;
  }
  return user.role === 'Admin';
}

module.exports = {
  getJwtSecret,
  protect,
  authorize,
  hasPermission,
  authorizePermission,
  getAuthorizedProjectFilter,
  canAccessProject,
  canManageProject,
};
