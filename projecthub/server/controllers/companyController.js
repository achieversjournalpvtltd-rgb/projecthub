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

async function getWorkflow(req, res, next) {
  try {
    const targetId = req.params.id || req.activeCompanyId || req.user.companyId;
    if (!targetId) {
      return res.json({
        companyId: null,
        companyName: 'Global Default',
        stages: (DEFAULT_WORKFLOW_BY_INDUSTRY['IT & Software'] || []).map((name, idx) => ({
          order: idx + 1,
          name,
          description: '',
          color: '#163b76',
        })),
      });
    }

    if (req.user.role !== 'Super Admin' && req.user.companyId?.toString() !== targetId.toString()) {
      return res.status(403).json({ message: 'Forbidden: cannot view another company workflow.' });
    }

    const company = await Company.findById(targetId).select('name industryType workflowStages workflowDetails');
    if (!company) return res.status(404).json({ message: 'Company not found.' });

    const stages =
      Array.isArray(company.workflowDetails) && company.workflowDetails.length > 0
        ? [...company.workflowDetails].sort((a, b) => a.order - b.order)
        : (company.workflowStages || []).map((name, idx) => ({
            order: idx + 1,
            name,
            description: '',
            color: '#163b76',
          }));

    return res.json({
      companyId: company._id,
      companyName: company.name,
      industryType: company.industryType,
      stages,
    });
  } catch (err) {
    next(err);
  }
}

async function updateWorkflow(req, res, next) {
  try {
    const targetId = req.params.id || req.activeCompanyId || req.user.companyId;
    if (!targetId) {
      return res.status(400).json({ message: 'Please select a company workspace first.' });
    }

    if (req.user.role !== 'Super Admin' && req.user.companyId?.toString() !== targetId.toString()) {
      return res.status(403).json({ message: 'Forbidden: cannot modify another company workflow.' });
    }

    const company = await Company.findById(targetId);
    if (!company) return res.status(404).json({ message: 'Company not found.' });

    const rawStages = Array.isArray(req.body.stages) ? req.body.stages : [];
    const cleaned = rawStages
      .map((s, idx) => ({
        order: idx + 1,
        name: String(s.name || '').trim(),
        description: String(s.description || '').trim(),
        color: String(s.color || '#163b76').trim(),
      }))
      .filter((s) => s.name.length > 0);

    if (cleaned.length === 0) {
      return res.status(400).json({ message: 'Workflow must have at least one stage.' });
    }

    company.workflowDetails = cleaned;
    company.workflowStages = cleaned.map((s) => s.name);
    await company.save();

    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `Updated workflow stages (${cleaned.length}) for company "${company.name}"`,
    });

    return res.json({
      message: 'Company workflow saved successfully.',
      companyId: company._id,
      stages: company.workflowDetails,
    });
  } catch (err) {
    next(err);
  }
}

async function getGroupedProjects(req, res, next) {
  try {
    const { search = '', status = '', sortBy = 'name', sortDir = 'asc' } = req.query;
    const companies = await Company.find({}).select('name industryType status brandColor').sort({ name: 1 });
    const projFilter = { isDeleted: { $ne: true } };
    if (status) projFilter.status = status;

    const allProjects = await Project.find(projFilter)
      .populate('projectManager', 'name email role')
      .populate('teamMembers', 'name email role')
      .sort({ createdAt: -1 });

    const q = search.trim().toLowerCase();
    const matchesSearch = (p) => {
      if (!q) return true;
      return (
        p.name?.toLowerCase().includes(q) ||
        p.projectId?.toLowerCase().includes(q) ||
        p.projectManager?.name?.toLowerCase().includes(q) ||
        (p.teamMembers || []).some((m) => m.name?.toLowerCase().includes(q))
      );
    };

    const sortProjects = (list) =>
      [...list].sort((a, b) => {
        const av = a[sortBy] ?? '';
        const bv = b[sortBy] ?? '';
        if (sortBy === 'progress') {
          return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av);
        }
        if (sortBy === 'expectedEndDate') {
          return sortDir === 'asc'
            ? new Date(av || 0) - new Date(bv || 0)
            : new Date(bv || 0) - new Date(av || 0);
        }
        return sortDir === 'asc'
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av));
      });

    const groups = companies.map((c) => {
      const companyProjects = sortProjects(
        allProjects.filter((p) => p.companyId && p.companyId.toString() === c._id.toString() && matchesSearch(p))
      );
      return {
        companyId: c._id,
        companyName: c.name,
        industryType: c.industryType,
        status: c.status,
        brandColor: c.brandColor || '#163b76',
        projectCount: companyProjects.length,
        activeCount: companyProjects.filter((p) => p.status !== 'Completed').length,
        completedCount: companyProjects.filter((p) => p.status === 'Completed').length,
        projects: companyProjects,
      };
    });

    const unassigned = sortProjects(allProjects.filter((p) => !p.companyId && matchesSearch(p)));
    if (unassigned.length > 0) {
      groups.push({
        companyId: 'unassigned',
        companyName: 'Unassigned / Platform Projects',
        industryType: 'General',
        status: 'Active',
        brandColor: '#64748b',
        projectCount: unassigned.length,
        activeCount: unassigned.filter((p) => p.status !== 'Completed').length,
        completedCount: unassigned.filter((p) => p.status === 'Completed').length,
        projects: unassigned,
      });
    }

    return res.json({ groups, totalProjects: allProjects.length });
  } catch (err) {
    next(err);
  }
}

async function getAttendanceSettings(req, res, next) {
  try {
    const targetId = req.params.id || req.activeCompanyId || req.user.companyId;
    if (!targetId) {
      return res.json({
        companyId: null,
        companyName: 'No Company Selected',
        policies: {
          shiftStart: '09:00',
          shiftEnd: '18:00',
          graceMinutes: 10,
          workplaceLabel: '',
          workplaceLat: null,
          workplaceLng: null,
          permittedRadiusMeters: 200,
          outsideRadiusAction: 'flag',
        },
      });
    }
    if (req.user.role !== 'Super Admin' && req.user.companyId?.toString() !== targetId.toString()) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const company = await Company.findById(targetId).select('name policies');
    if (!company) return res.status(404).json({ message: 'Company not found.' });
    return res.json({ companyId: company._id, companyName: company.name, policies: company.policies });
  } catch (err) {
    next(err);
  }
}

async function updateAttendanceSettings(req, res, next) {
  try {
    const targetId = req.params.id || req.activeCompanyId || req.user.companyId;
    if (!targetId) {
      return res.status(400).json({ message: 'Please select a company workspace first.' });
    }
    if (req.user.role !== 'Super Admin' && req.user.companyId?.toString() !== targetId.toString()) {
      return res.status(403).json({ message: 'Forbidden: cannot modify another company settings.' });
    }
    const company = await Company.findById(targetId);
    if (!company) return res.status(404).json({ message: 'Company not found.' });

    const {
      shiftStart,
      shiftEnd,
      graceMinutes,
      workplaceLabel,
      workplaceLat,
      workplaceLng,
      permittedRadiusMeters,
      outsideRadiusAction,
    } = req.body;

    const current = company.policies ? company.policies.toObject() : {};
    company.policies = {
      ...current,
      ...(shiftStart !== undefined ? { shiftStart: String(shiftStart).trim() } : {}),
      ...(shiftEnd !== undefined ? { shiftEnd: String(shiftEnd).trim() } : {}),
      ...(graceMinutes !== undefined ? { graceMinutes: Math.max(0, Number(graceMinutes) || 0) } : {}),
      ...(workplaceLabel !== undefined ? { workplaceLabel: String(workplaceLabel).trim() } : {}),
      ...(workplaceLat !== undefined ? { workplaceLat: workplaceLat === '' || workplaceLat === null ? null : Number(workplaceLat) } : {}),
      ...(workplaceLng !== undefined ? { workplaceLng: workplaceLng === '' || workplaceLng === null ? null : Number(workplaceLng) } : {}),
      ...(permittedRadiusMeters !== undefined
        ? { permittedRadiusMeters: Math.max(10, Math.min(50000, Number(permittedRadiusMeters) || 200)) }
        : {}),
      ...(outsideRadiusAction && ['reject', 'flag'].includes(outsideRadiusAction)
        ? { outsideRadiusAction }
        : {}),
    };

    await company.save();
    return res.json({ message: 'Attendance settings saved.', policies: company.policies });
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
  getWorkflow,
  updateWorkflow,
  getGroupedProjects,
  getAttendanceSettings,
  updateAttendanceSettings,
};
