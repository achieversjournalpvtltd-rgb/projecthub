const { Invoice } = require('../models/Invoice');
const { Project } = require('../models/Project');
const { User } = require('../models/User');
const { getAuthorizedProjectFilter, canAccessProject } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

async function getInvoices(req, res, next) {
  try {
    const { status, projectId } = req.query;
    let query = {};

    if (req.user.role !== 'Admin') {
      const authorizedProjects = await Project.find(getAuthorizedProjectFilter(req.user)).select('_id');
      const allowedIds = authorizedProjects.map((p) => p._id);
      query = {
        $and: [
          { projectId: { $in: allowedIds } },
          { employee: req.user._id },
        ],
      };
    }

    if (status) query.status = status;
    if (projectId) query.projectId = projectId;

    const invoices = await Invoice.find(query)
      .populate('projectId', 'name projectId clientName')
      .populate('employee', 'name email role')
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 });

    return res.json({ invoices });
  } catch (err) {
    next(err);
  }
}

async function createInvoice(req, res, next) {
  try {
    const {
      projectId,
      clientName,
      monthYear,
      items = [],
      subTotal = 0,
      taxPercent = 0,
      currency = 'INR',
      dueDate,
      notes,
      status = 'Pending Approval',
    } = req.body;

    if (!projectId) {
      return res.status(400).json({ message: 'Please select an assigned project for this invoice.' });
    }

    const project = await Project.findById(projectId);
    if (!project) return res.status(404).json({ message: 'Project not found.' });
    if (!canAccessProject(req.user, project)) {
      return res.status(403).json({
        message: 'Access denied: you can only create invoices for projects you are assigned to.',
      });
    }

    const finalStatus = ['Draft', 'Pending Approval'].includes(status) ? status : 'Pending Approval';

    const invoice = await Invoice.create({
      employee: req.user._id,
      employeeName: req.user.name,
      projectId: project._id,
      projectName: project.name,
      clientName: (clientName || project.clientName || '').trim(),
      monthYear:
        monthYear ||
        new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' }),
      items: Array.isArray(items) ? items : [],
      subTotal: Number(subTotal) || 0,
      taxPercent: Number(taxPercent) || 0,
      currency,
      dueDate: dueDate || null,
      notes: (notes || '').trim(),
      status: finalStatus,
      submittedAt: finalStatus === 'Pending Approval' ? new Date() : null,
    });

    if (finalStatus === 'Pending Approval') {
      const admins = await User.find({ role: 'Admin', isActive: true }).select('_id');
      await createAndEmitNotification({
        userIds: admins.map((a) => a._id).filter((id) => id.toString() !== req.user._id.toString()),
        title: 'Employee Invoice Submitted',
        message: `${req.user.name} sent invoice ${invoice.invoiceNumber} (${currency} ${invoice.totalAmount}) for ${project.name} to Admin for approval.`,
        type: 'system',
        relatedProject: project._id,
      });
    }

    await logActivity({
      user: req.user,
      projectId: project._id,
      action: 'invoice_created',
      description: `${req.user.name} created invoice ${invoice.invoiceNumber} (${finalStatus}) for ${project.name}`,
    });

    const populated = await Invoice.findById(invoice._id)
      .populate('projectId', 'name projectId clientName')
      .populate('employee', 'name email role');

    return res.status(201).json({ invoice: populated });
  } catch (err) {
    next(err);
  }
}

async function reviewInvoice(req, res, next) {
  try {
    const { status, reviewNotes = '' } = req.body;
    if (!['Approved', 'Rejected', 'Pending Approval'].includes(status)) {
      return res.status(400).json({ message: 'Invalid invoice status.' });
    }

    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ message: 'Invoice not found.' });

    if (status === 'Pending Approval') {
      if (invoice.employee.toString() !== req.user._id.toString() && req.user.role !== 'Admin') {
        return res.status(403).json({ message: 'Permission denied.' });
      }
      invoice.status = 'Pending Approval';
      invoice.submittedAt = new Date();
      await invoice.save();

      const admins = await User.find({ role: 'Admin', isActive: true }).select('_id');
      await createAndEmitNotification({
        userIds: admins.map((a) => a._id),
        title: 'Invoice Sent for Approval',
        message: `${req.user.name} sent invoice ${invoice.invoiceNumber} for Admin approval.`,
        type: 'system',
        relatedProject: invoice.projectId,
      });

      return res.json({ invoice });
    }

    if (req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'Only Admin can approve or reject invoices.' });
    }

    invoice.status = status;
    invoice.reviewedBy = req.user._id;
    invoice.reviewedAt = new Date();
    invoice.reviewNotes = reviewNotes.trim();
    await invoice.save();

    await createAndEmitNotification({
      userIds: [invoice.employee],
      title: `Invoice ${status}`,
      message: `Admin ${status.toLowerCase()} your invoice ${invoice.invoiceNumber} (${invoice.currency} ${invoice.totalAmount}).`,
      type: 'system',
      relatedProject: invoice.projectId,
    });

    await logActivity({
      user: req.user,
      projectId: invoice.projectId,
      action: 'invoice_reviewed',
      description: `Admin ${status.toLowerCase()} invoice ${invoice.invoiceNumber} from ${invoice.employeeName}`,
    });

    const populated = await Invoice.findById(invoice._id)
      .populate('projectId', 'name projectId clientName')
      .populate('employee', 'name email role')
      .populate('reviewedBy', 'name email');

    return res.json({ invoice: populated });
  } catch (err) {
    next(err);
  }
}

async function deleteInvoice(req, res, next) {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ message: 'Invoice not found.' });

    const isOwner = invoice.employee.toString() === req.user._id.toString();
    if (req.user.role !== 'Admin' && !(isOwner && invoice.status === 'Draft')) {
      return res.status(403).json({ message: 'Permission denied to delete this invoice.' });
    }

    await invoice.deleteOne();
    return res.json({ message: 'Invoice deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getInvoices,
  createInvoice,
  reviewInvoice,
  deleteInvoice,
};
