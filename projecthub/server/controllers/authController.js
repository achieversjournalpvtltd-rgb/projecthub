const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const { User } = require('../models/User');
const Settings = require('../models/Settings');
const { getJwtSecret } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');

function signToken(userId, rememberMe = false) {
  return jwt.sign({ id: userId }, getJwtSecret(), {
    expiresIn: rememberMe ? '30d' : '24h',
  });
}

function formatUserResponse(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    profileImage: user.profileImage,
    jobTitle: user.jobTitle,
    department: user.department,
    themePreference: user.themePreference,
    mustChangePassword: Boolean(user.mustChangePassword),
    createdAt: user.createdAt,
  };
}

async function register(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }

    const { name, email, password, confirmPassword } = req.body;
    if (password !== confirmPassword) {
      return res.status(400).json({ message: 'Password and confirm password do not match.' });
    }

    const settings = await Settings.findOne({ key: 'global' });
    if (settings && settings.allowSelfRegistration === false) {
      return res.status(403).json({ message: 'Self-registration is disabled by the administrator.' });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const userCount = await User.countDocuments();
    // First registered user on an empty database becomes Admin; others receive default role.
    const assignedRole = userCount === 0 ? 'Admin' : settings?.defaultRegistrationRole || 'Developer';

    const user = await User.create({
      name,
      email,
      password,
      role: assignedRole,
    });

    await logActivity({
      user,
      action: 'user_registered',
      description: `${user.name} registered as ${user.role}`,
    });

    const token = signToken(user._id, false);
    return res.status(201).json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg });
    }

    const { email, password, rememberMe } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const token = signToken(user._id, Boolean(rememberMe));
    return res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
}

async function getMe(req, res) {
  return res.json({ user: formatUserResponse(req.user) });
}

async function updateMe(req, res, next) {
  try {
    const { name, jobTitle, department, themePreference, currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (name) user.name = name.trim();
    if (jobTitle !== undefined) user.jobTitle = jobTitle.trim();
    if (department !== undefined) user.department = department.trim();
    if (themePreference && ['dark', 'light'].includes(themePreference)) {
      user.themePreference = themePreference;
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ message: 'Current password is required to set a new password.' });
      }
      const match = await user.comparePassword(currentPassword);
      if (!match) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ message: 'New password must be at least 6 characters.' });
      }
      user.password = newPassword;
    }

    await user.save();
    return res.json({ user: formatUserResponse(user) });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters.' });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'New password and confirm password do not match.' });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (currentPassword) {
      const match = await user.comparePassword(currentPassword);
      if (!match) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
    }

    if (await user.comparePassword(newPassword)) {
      return res.status(400).json({ message: 'New password must be different from your temporary password.' });
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save();

    await logActivity({
      user,
      action: 'password_changed',
      description: `${user.name} updated their account password`,
    });

    return res.json({
      message: 'Password updated successfully.',
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  getMe,
  updateMe,
  changePassword,
};
