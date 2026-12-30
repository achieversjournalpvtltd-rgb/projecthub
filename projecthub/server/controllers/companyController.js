const { Company, INDUSTRY_TEMPLATES, DEFAULT_WORKFLOW_BY_INDUSTRY } = require('../models/Company');
const { User, DEFAULT_ADMIN_PERMISSIONS } = require('../models/User');
const { Project } = require('../models/Project');
const { logActivity } = require('../utils/activityLogger');

function toSlug(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `company-${Date.now()}`;
}

async function getIndustryTemplates(req, res) {
  return res.json({
    industries: INDUSTRY_TEMPLATES,
    defaultWorkflows: DEFAULT_WORKFLOW_BY_INDUSTRY,
  });
}

async function getCompanies(req, res, next) {
  try {
    const companies = await Company.find({}).sort({ createdAt: -1 });
    const enriched = await Promise.all(
      companies.map(async (c) => {
        const [employeeCount, projectCount, activeProjectCount, adminUser] = await Promise.all([
          User.countDocuments({ companyId: c._id, isActive: true }),
          Project.countDocuments({ companyId: c._id, isDeleted: { $ne: true } }),
          Project.countDocuments({
            companyId: c._id,
            isDeleted: { $ne: true },
            status: { $nin: ['Completed'] },
          }),
          User.findOne({ companyId: c._id, role: 'Admin' }).select('name email'),
        ]);
        return {
          ...c.toObject(),
          employeeCount,
          projectCount,
          activeProjectCount,
          adminUser: adminUser || null,
        };
      })
    );

    const summary = {
      totalCompanies: enriched.length,
      activeCompanies: enriched.filter((c) => c.status === 'Active').length,
      suspendedCompanies: enriched.filter((c) => c.status === 'Suspended').length,
      totalEmployees: enriched.reduce((sum, c) => sum + c.employeeCount, 0),
      totalProjects: enriched.reduce((sum, c) => sum + c.projectCount, 0),
    };

    return res.json({ companies: enriched, summary });
  } catch (err) {
    next(err);
  }
}

async function getCurrentCompany(req, res, next) {
  try {
    const companyId = req.activeCompanyId || req.user.companyId;
    if (!companyId) {
      return res.json({ company: null });
    }
    const company = await Company.findById(companyId);
    if (!company) return res.json({ company: null });
    return res.json({ company });
  } catch (err) {
    next(err);
  }
}

async function createCompany(req, res, next) {
  try {
    const {
      name,
      industryType = 'General Business',
      contactEmail = '',
      contactPhone = '',
      address = '',
      brandColor = '#163b76',
      employeeLimit = 50,
      workflowStages,
      enabledModules,
      policies,
      adminName,
      adminEmail,
      adminPassword,
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Company name is required.' });
    }

    let slug = toSlug(name);
    const exists = await Company.findOne({ slug });
    if (exists) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const stages =
      Array.isArray(workflowStages) && workflowStages.length > 0
        ? workflowStages.map((s) => String(s).trim()).filter(Boolean)
        : DEFAULT_WORKFLOW_BY_INDUSTRY[industryType] || DEFAULT_WORKFLOW_BY_INDUSTRY['General Business'];

    const company = await Company.create({
      name: name.trim(),
      slug,
      industryType,
      contactEmail: contactEmail.trim(),
      contactPhone: contactPhone.trim(),
      address: address.trim(),
      brandColor: brandColor || '#163b76',
      employeeLimit: Math.max(1, Number(employeeLimit) || 50),
      workflowStages: stages,
      enabledModules: enabledModules || undefined,
      policies: policies || undefined,
      createdBy: req.user._id,
    });

    let createdAdmin = null;
    if (adminEmail && adminEmail.trim()) {
      const normalizedEmail = adminEmail.trim().toLowerCase();
      const existingUser = await User.findOne({ email: normalizedEmail });
      if (existingUser) {
        existingUser.companyId = company._id;
        if (existingUser.role !== 'Super Admin') {
          existingUser.role = 'Admin';
          existingUser.permissions = { ...DEFAULT_ADMIN_PERMISSIONS };
        }
        await existingUser.save();
        createdAdmin = existingUser;
      } else {
        createdAdmin = await User.create({
          name: (adminName || `${name} Admin`).trim(),
          email: normalizedEmail,
          password: adminPassword || 'admin123',
          role: 'Admin',
          companyId: company._id,
          jobTitle: 'Company Administrator',
          department: 'Management',
          mustChangePassword: true,
          permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
          invitedBy: req.user._id,
        });
      }
    }

    await logActivity({
      user: req.user,
      action: 'project_created',
      description: `Created company workspace "${company.name}" (${company.industryType})`,
    });

    return res.status(201).json({
      company,
      adminUser: createdAdmin
        ? { _id: createdAdmin._id, name: createdAdmin.name, email: createdAdmin.email, role: createdAdmin.role }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCompany(req, res, next) {
  try {
    const targetId = req.params.id || req.activeCompanyId || req.user.companyId;
    if (!targetId) {
      return res.status(400).json({ message: 'Company ID is required.' });
    }

    // Only Super Admin can edit other companies
    if (req.user.role !== 'Super Admin' && req.user.companyId?.toString() !== targetId.toString()) {
      return res.status(403).json({ message: 'Forbidden: cannot modify another company.' });
    }

    const company = await Company.findById(targetId);
    if (!company) {
      return res.status(404).json({ message: 'Company not found.' });
    }

    const updatable = ['name', 'industryType', 'contactEmail', 'contactPhone', 'address', 'brandColor', 'logoUrl'];
    updatable.forEach((field) => {
      if (req.body[field] !== undefined) company[field] = req.body[field];
    });

    if (req.user.role === 'Super Admin') {
      if (req.body.status) company.status = req.body.status;
      if (req.body.employeeLimit !== undefined) company.employeeLimit = Math.max(1, Number(req.body.employeeLimit) || 50);
    }

    if (Array.isArray(req.body.workflowStages)) {
      const cleaned = req.body.workflowStages.map((s) => String(s).trim()).filter(Boolean);
      if (cleaned.length > 0) company.workflowStages = cleaned;
    }

    if (req.body.enabledModules && typeof req.body.enabledModules === 'object') {
      company.enabledModules = {
        ...company.enabledModules.toObject(),
        ...req.body.enabledModules,
      };
    }

    if (req.body.policies && typeof req.body.policies === 'object') {
      company.policies = {
        ...company.policies.toObject(),
        ...req.body.policies,
      };
    }

    await company.save();

    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `Updated settings & policies for company "${company.name}"`,
    });

    return res.json({ company });
  } catch (err) {
    next(err);
  }
}

async function deleteCompany(req, res, next) {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(404).json({ message: 'Company not found.' });
    }
    company.status = company.status === 'Active' ? 'Suspended' : 'Active';
    await company.save();
    return res.json({
      company,
      message: `Company "${company.name}" is now ${company.status}.`,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getIndustryTemplates,
  getCompanies,
  getCurrentCompany,
  createCompany,
  updateCompany,
  deleteCompany,
};
