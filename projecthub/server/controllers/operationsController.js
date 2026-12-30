const { Customer } = require('../models/Customer');
const { Project } = require('../models/Project');
const { Task } = require('../models/Task');
const { Expense } = require('../models/Expense');
const { Quotation } = require('../models/Quotation');
const { Attendance } = require('../models/Attendance');
const Repository = require('../models/Repository');
const Document = require('../models/Document');
const { logActivity } = require('../utils/activityLogger');

function scopeFilter(req) {
  if (req.user.role === 'Super Admin') {
    return req.activeCompanyId ? { companyId: req.activeCompanyId } : {};
  }
  return req.user.companyId ? { companyId: req.user.companyId } : {};
}

// --- CUSTOMERS ---
async function getCustomers(req, res, next) {
  try {
    const filter = scopeFilter(req);
    const customers = await Customer.find(filter).sort({ name: 1 });
    const projects = await Project.find({ ...filter, isDeleted: { $ne: true } }).select('clientName totalBudget status');

    const projStats = {};
    projects.forEach((p) => {
      const key = (p.clientName || '').trim().toLowerCase();
      if (!key) return;
      if (!projStats[key]) projStats[key] = { count: 0, totalBudget: 0, active: 0 };
      projStats[key].count += 1;
      projStats[key].totalBudget += Number(p.totalBudget) || 0;
      if (p.status !== 'Completed') projStats[key].active += 1;
    });

    const enriched = customers.map((c) => {
      const st = projStats[c.name.trim().toLowerCase()] || { count: 0, totalBudget: 0, active: 0 };
      return {
        ...c.toObject(),
        projectCount: st.count,
        activeProjects: st.active,
        totalValue: st.totalBudget,
      };
    });

    return res.json({ customers: enriched });
  } catch (err) {
    next(err);
  }
}

async function createCustomer(req, res, next) {
  try {
    const { name, contactPerson, email, phone, gstNumber, address, notes } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Customer name is required.' });
    }
    const customer = await Customer.create({
      companyId: req.activeCompanyId || req.user.companyId || null,
      name: name.trim(),
      contactPerson: (contactPerson || '').trim(),
      email: (email || '').trim(),
      phone: (phone || '').trim(),
      gstNumber: (gstNumber || '').trim(),
      address: (address || '').trim(),
      notes: (notes || '').trim(),
      createdBy: req.user._id,
    });
    return res.status(201).json({ customer });
  } catch (err) {
    next(err);
  }
}

async function updateCustomer(req, res, next) {
  try {
    const customer = await Customer.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    return res.json({ customer });
  } catch (err) {
    next(err);
  }
}

async function deleteCustomer(req, res, next) {
  try {
    const customer = await Customer.findByIdAndDelete(req.params.id);
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    return res.json({ message: `Customer "${customer.name}" deleted.` });
  } catch (err) {
    next(err);
  }
}

// --- UNIFIED APPROVALS QUEUE ---
async function getPendingApprovals(req, res, next) {
  try {
    const [pendingExpenses, pendingAttendance, pendingQuotations] = await Promise.all([
      Expense.find({ status: { $in: ['Pending', 'Resubmitted'] } })
        .populate('developerId', 'name email department')
        .populate('projectId', 'name projectId')
        .sort({ createdAt: -1 })
        .limit(100),
      Attendance.find({
        ...scopeFilter(req),
        'correctionRequest.requested': true,
        'correctionRequest.status': 'Pending',
      })
        .populate('userId', 'name email department')
        .sort({ updatedAt: -1 })
        .limit(100),
      Quotation.find({ confirmationStatus: { $in: ['Pending Review', 'Draft'] } })
        .populate('projectId', 'name projectId')
        .populate('uploadedBy', 'name email')
        .sort({ createdAt: -1 })
        .limit(50)
        .catch(() => []),
    ]);

    return res.json({
      pendingExpenses,
      pendingAttendance,
      pendingQuotations,
      counts: {
        expenses: pendingExpenses.length,
        attendance: pendingAttendance.length,
        quotations: pendingQuotations.length,
        total: pendingExpenses.length + pendingAttendance.length + pendingQuotations.length,
      },
    });
  } catch (err) {
    next(err);
  }
}

// --- RECYCLE BIN ---
async function getRecycleBin(req, res, next) {
  try {
    const filter = { ...scopeFilter(req), isDeleted: true };
    const deletedProjects = await Project.find(filter)
      .populate('projectManager', 'name email')
      .populate('deletedBy', 'name email')
      .sort({ deletedAt: -1 });
    return res.json({ projects: deletedProjects });
  } catch (err) {
    next(err);
  }
}

async function restoreProject(req, res, next) {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    project.isDeleted = false;
    project.deletedAt = null;
    project.deletedBy = null;
    project.cancellationReason = '';
    await project.save();

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'project_updated',
      description: `Restored project "${project.name}" from Recycle Bin`,
    });

    return res.json({ message: `Project "${project.name}" restored.`, project });
  } catch (err) {
    next(err);
  }
}

async function purgeProject(req, res, next) {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found.' });

    await Promise.all([
      Task.deleteMany({ projectId: project._id }),
      Repository.deleteMany({ projectId: project._id }),
      Document.deleteMany({ projectId: project._id }),
      project.deleteOne(),
    ]);

    await logActivity({
      user: req.user,
      action: 'project_deleted',
      description: `Permanently deleted project "${project.name}" (${project.projectId})`,
    });

    return res.json({ message: `Project "${project.name}" permanently deleted.` });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getPendingApprovals,
  getRecycleBin,
  restoreProject,
  purgeProject,
};
