const path = require('path');
const fs = require('fs');
const { Expense, EXPENSE_STATUSES } = require('../models/Expense');
const { Project } = require('../models/Project');
const { User } = require('../models/User');
const { getAuthorizedProjectFilter, canAccessProject } = require('../middleware/auth');
const { UPLOADS_ROOT, resolveSafeUploadPath } = require('../middleware/upload');
const { logActivity } = require('../utils/activityLogger');
const {
  parseExpenseAudioWithGemini,
  parseExpenseTextWithGemini,
} = require('../services/geminiService');
const { createAndEmitNotification } = require('../socket/socketHandler');

function formatMonthYear(dateVal) {
  const d = dateVal ? new Date(dateVal) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' });
  }
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function normalizeStatus(raw = '') {
  const s = String(raw).trim().toLowerCase();
  if (s === 'draft') return 'Draft';
  if (s === 'pending') return 'Pending';
  if (s === 'approved') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  if (s === 'resubmitted') return 'Resubmitted';
  return 'Pending';
}

function detectCategory(text = '') {
  const lower = text.toLowerCase();
  if (/travel|uber|ola|auto|bus|train|flight|petrol|diesel|fuel|cab|ticket/.test(lower)) return 'Travel';
  if (/coffee|tea|lunch|dinner|breakfast|food|snack|saapadu|tiffin|biryani|hotel/.test(lower)) return 'Food';
  if (/cursor|chatgpt|claude|software|subscription|domain|hosting|server|aws|vercel/.test(lower)) return 'Software';
  if (/wash|electricity|eb|bill|internet|wifi|recharge|utility|utilities|water/.test(lower)) return 'Utilities';
  if (/salary|wages|stipend|payout/.test(lower)) return 'Salary';
  if (/laptop|mouse|keyboard|monitor|hardware|device/.test(lower)) return 'Hardware';
  return 'Other';
}

function detectPaymentMethod(text = '') {
  const lower = text.toLowerCase();
  if (/\bupi\b|\bgpay\b|\bphonepe\b|\bpaytm\b/.test(lower)) return 'UPI';
  if (/\bcash\b/.test(lower)) return 'Cash';
  if (/\bcard\b|\bcredit\b|\bdebit\b/.test(lower)) return 'Card';
  if (/\bbank\b|\bneft\b|\bimps\b|\btransfer\b/.test(lower)) return 'Bank Transfer';
  return '';
}

/**
 * Deterministic multi-item fallback parser for English / Tanglish / Tamil text
 * (e.g. "I spent 500 rupees for project travel and 200 rupees for food").
 */
function parseMultiExpenseFallback(text = '') {
  const raw = String(text).trim();
  const clauses = raw.split(/\s+(?:and|&|,|plus|apram|athoda)\s+/i).filter((c) => /\d/.test(c));
  const segments = clauses.length > 0 ? clauses : [raw];

  const paymentMethod = detectPaymentMethod(raw);
  const items = segments.map((seg) => {
    const amountMatch = seg.match(/(\d+(?:[.,]\d{1,2})?)/);
    const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 0;
    const category = detectCategory(seg);
    const description =
      seg
        .replace(/\b(?:i|spent|paid|for|project|rs\.?|rupees?|inr|amount|rooba|ruba|ku|on)\b/gi, ' ')
        .replace(/\d+(?:[.,]\d{1,2})?/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || category;

    return {
      amount,
      category,
      description: description.charAt(0).toUpperCase() + description.slice(1),
      date: '',
      project: '',
      paymentMethod,
    };
  });

  const validItems = items.filter((i) => i.amount > 0);
  const finalItems = validItems.length > 0 ? validItems : items;
  const totalAmount = finalItems.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const unclearFields = [];
  if (!paymentMethod) unclearFields.push('paymentMethod');
  unclearFields.push('project', 'date');

  return {
    transcript: raw,
    expenses: finalItems,
    totalAmount,
    unclearFields,
    source: 'text-parser',
  };
}

/**
 * Step 1 of Gemini Voice Workflow:
 * Receive audio (or text), extract structured expense items, validate, and return WITHOUT saving.
 */
async function extractVoiceExpense(req, res, next) {
  try {
    const { transcript = '' } = req.body;
    let extracted = null;

    if (req.file && req.file.buffer) {
      extracted = await parseExpenseAudioWithGemini(req.file.buffer, req.file.mimetype);
    }

    if (!extracted && transcript.trim()) {
      extracted = await parseExpenseTextWithGemini(transcript);
      if (!extracted) {
        extracted = parseMultiExpenseFallback(transcript);
      }
    }

    if (!extracted) {
      return res.status(400).json({
        message:
          'Could not transcribe audio. Ensure GEMINI_API_KEY is configured in server/.env or type/speak clearly.',
      });
    }

    if (!Array.isArray(extracted.expenses) || extracted.expenses.length === 0) {
      return res.status(400).json({
        message: `Heard "${extracted.transcript}", but could not detect an expense item or amount.`,
      });
    }

    return res.json({
      extracted,
      message: `Extracted ${extracted.expenses.length} expense item(s) totaling ₹${extracted.totalAmount}. Please review and confirm before saving.`,
    });
  } catch (err) {
    next(err);
  }
}

async function getExpenses(req, res, next) {
  try {
    const { status, projectId, employee, developerId, monthYear, startDate, endDate } = req.query;

    const projects = await Project.find(
      getAuthorizedProjectFilter(req.user, req.activeCompanyId)
    )
      .populate('teamMembers', 'name email role')
      .sort({ createdAt: -1 });

    const allowedIds = projects.map((p) => p._id);
    const expenseQuery = { projectId: { $in: allowedIds } };

    if (req.user.role === 'Admin' || req.user.role === 'Super Admin') {
      // Admin/Super Admin views expenses strictly within the active company's projects
      if (projectId) {
        if (!allowedIds.some((id) => id.toString() === projectId)) {
          return res.status(403).json({ message: 'Forbidden: project outside active company.' });
        }
        expenseQuery.projectId = projectId;
      }
      if (developerId) expenseQuery.developerId = developerId;
      if (employee) expenseQuery.employeeName = employee;
    } else {
      // Developers can access ONLY their own expenses on projects they are assigned to
      expenseQuery.projectId = { $in: allowedIds };
      expenseQuery.$or = [{ developerId: req.user._id }, { employee: req.user._id }];
      if (projectId) {
        if (!allowedIds.some((id) => id.toString() === projectId.toString())) {
          return res.status(403).json({
            message: 'Access denied: you are not assigned to this project.',
          });
        }
        expenseQuery.projectId = projectId;
      }
    }

    if (status) {
      expenseQuery.status = new RegExp(`^${status.trim()}$`, 'i');
    }
    if (monthYear) expenseQuery.monthYear = monthYear;
    if (startDate || endDate) {
      expenseQuery.expenseDate = {};
      if (startDate) expenseQuery.expenseDate.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        expenseQuery.expenseDate.$lte = end;
      }
    }

    const [expenses, allScopedExpenses] = await Promise.all([
      Expense.find(expenseQuery)
        .populate('projectId', 'name projectId clientName')
        .populate('developerId', 'name email role')
        .populate('approvedBy', 'name email')
        .sort({ expenseDate: -1, createdAt: -1 }),
      Expense.find(
        req.user.role === 'Admin'
          ? {}
          : { projectId: { $in: allowedIds }, $or: [{ developerId: req.user._id }, { employee: req.user._id }] }
      ).select('projectId amount status employeeName monthYear'),
    ]);

    const budgets = projects.map((p) => {
      const pid = p._id.toString();
      const projExpenses = allScopedExpenses.filter((e) => e.projectId?.toString() === pid);
      const approvedSpent = projExpenses
        .filter((e) => String(e.status).toLowerCase() === 'approved')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const pendingReserved = projExpenses
        .filter((e) => ['pending', 'resubmitted'].includes(String(e.status).toLowerCase()))
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const rejectedTotal = projExpenses
        .filter((e) => String(e.status).toLowerCase() === 'rejected')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

      const totalBudget =
        Number(p.totalBudget) > 0 ? Number(p.totalBudget) : Number(p.quotation?.amount) || 0;
      const remainingBudget = totalBudget - approvedSpent - pendingReserved;
      const assignedEmployees = (p.teamMembers || []).map((m) => m.name).filter(Boolean);

      return {
        _id: p._id,
        projectId: p.projectId,
        projectName: p.name,
        clientName: p.clientName || '—',
        currency: p.quotation?.currency || 'INR',
        totalBudget,
        approvedSpent,
        pendingReserved,
        rejectedTotal,
        remainingBudget,
        isOverBudget: remainingBudget < 0,
        assignedEmployees,
        assignedEmployeesText: assignedEmployees.join(', ') || 'Unassigned',
        quotationStatus: p.quotation?.status || 'Draft',
        quotationReference: p.quotation?.referenceId || '',
        quotationSource: p.quotation?.source || 'Manual',
      };
    });

    const employees = [...new Set(allScopedExpenses.map((e) => e.employeeName).filter(Boolean))].sort();
    const months = [...new Set(allScopedExpenses.map((e) => e.monthYear).filter(Boolean))];

    return res.json({
      expenses,
      budgets,
      filters: {
        employees,
        months,
        projects: projects.map((p) => ({ _id: p._id, name: p.name, projectId: p.projectId })),
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Save confirmed expense(s) (manual or voice-extracted) with optional receipt upload.
 */
async function createExpense(req, res, next) {
  try {
    let itemsPayload = [];
    if (req.body.items) {
      itemsPayload =
        typeof req.body.items === 'string' ? JSON.parse(req.body.items) : req.body.items;
    } else {
      itemsPayload = [
        {
          projectId: req.body.projectId,
          category: req.body.category,
          description: req.body.description,
          amount: req.body.amount,
          expenseDate: req.body.expenseDate,
          paymentMethod: req.body.paymentMethod,
          monthYear: req.body.monthYear,
        },
      ];
    }

    if (!Array.isArray(itemsPayload) || itemsPayload.length === 0) {
      return res.status(400).json({ message: 'At least one expense item is required.' });
    }

    const requestedStatus = normalizeStatus(req.body.status || 'Pending');
    // Developers cannot self-approve; only Draft or Pending allowed at creation for Developers
    const finalStatus =
      req.user.role === 'Admin' && requestedStatus === 'Approved'
        ? 'Approved'
        : requestedStatus === 'Draft'
        ? 'Draft'
        : 'Pending';

    const inputMethod = req.body.inputMethod === 'voice' ? 'voice' : 'manual';
    const originalTranscription = String(req.body.originalTranscription || '').trim();

    let receiptStoragePath = '';
    let receiptOriginalName = '';
    if (req.file) {
      receiptStoragePath = path.relative(UPLOADS_ROOT, req.file.path);
      receiptOriginalName = req.file.originalname;
    }

    const createdExpenses = [];

    for (const item of itemsPayload) {
      const targetProjectId = item.projectId || req.body.projectId;
      if (!targetProjectId || !item.description?.trim() || !(Number(item.amount) > 0)) {
        return res.status(400).json({
          message: 'Each expense requires a valid project, description, and amount > 0.',
        });
      }

      const project = await Project.findById(targetProjectId);
      if (!project) return res.status(404).json({ message: 'Selected project not found.' });
      if (!canAccessProject(req.user, project)) {
        return res.status(403).json({
          message: 'Access denied: you can only submit expenses for projects you are assigned to.',
        });
      }

      const expDate = item.expenseDate ? new Date(item.expenseDate) : new Date();
      const created = await Expense.create({
        developerId: req.user._id,
        employee: req.user._id,
        employeeName: req.user.name,
        projectId: project._id,
        projectName: project.name,
        monthYear: item.monthYear || formatMonthYear(expDate),
        category: item.category || 'Other',
        description: item.description.trim(),
        amount: Number(item.amount),
        currency: item.currency || project.quotation?.currency || 'INR',
        paymentMethod: item.paymentMethod || req.body.paymentMethod || 'UPI',
        inputMethod,
        originalTranscription,
        receiptStoragePath,
        receiptOriginalName,
        receiptUrl: receiptStoragePath ? 'uploaded' : '',
        status: finalStatus,
        expenseDate: expDate,
        submittedAt: finalStatus === 'Pending' ? new Date() : null,
        approvedBy: finalStatus === 'Approved' ? req.user._id : null,
        approvedAt: finalStatus === 'Approved' ? new Date() : null,
        createdBy: req.user._id,
      });

      if (receiptStoragePath) {
        created.receiptUrl = `/api/expenses/${created._id}/receipt`;
        await created.save();
      }

      createdExpenses.push(created);

      await logActivity({
        user: req.user,
        projectId: project._id,
        action: 'expense_created',
        description: `${req.user.name} saved ${inputMethod} expense "${created.description}" (₹${created.amount}) [${finalStatus}]`,
      });
    }

    if (finalStatus === 'Pending') {
      const totalSum = createdExpenses.reduce((s, e) => s + e.amount, 0);
      const admins = await User.find({ role: 'Admin', isActive: true }).select('_id');
      await createAndEmitNotification({
        userIds: admins.map((a) => a._id).filter((id) => id.toString() !== req.user._id.toString()),
        title: 'New Expense Awaiting Approval',
        message: `${req.user.name} submitted ${createdExpenses.length} expense(s) totaling ₹${totalSum} for Admin approval.`,
        type: 'system',
        relatedProject: createdExpenses[0].projectId,
      });

      await createAndEmitNotification({
        userIds: [req.user._id],
        title: 'Expense Submitted',
        message: `Your expense submission (₹${totalSum}) has been sent to Admin for approval.`,
        type: 'system',
        relatedProject: createdExpenses[0].projectId,
      });
    }

    return res.status(201).json({
      expense: createdExpenses[0],
      expenses: createdExpenses,
      message:
        finalStatus === 'Draft'
          ? `Saved ${createdExpenses.length} draft expense(s).`
          : `Submitted ${createdExpenses.length} expense(s) for Admin approval.`,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Developer edits a Draft/Rejected expense or Resubmits it to Admin.
 * Approved expenses are locked against unauthorized modification.
 */
async function updateExpense(req, res, next) {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ message: 'Expense not found.' });

    if (expense.status === 'Approved') {
      return res.status(403).json({ message: 'Approved expenses cannot be modified.' });
    }

    const isOwner = expense.developerId?.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'You can only edit your own expenses.' });
    }

    if (req.user.role !== 'Admin' && !['Draft', 'Rejected'].includes(expense.status)) {
      return res.status(403).json({
        message: 'Only Draft or Rejected expenses can be edited or resubmitted.',
      });
    }

    if (req.body.projectId) {
      const project = await Project.findById(req.body.projectId);
      if (!project || !canAccessProject(req.user, project)) {
        return res.status(403).json({ message: 'Invalid or unassigned project.' });
      }
      expense.projectId = project._id;
      expense.projectName = project.name;
    }

    if (req.body.category) expense.category = req.body.category;
    if (req.body.description) expense.description = req.body.description.trim();
    if (req.body.amount !== undefined) {
      if (!(Number(req.body.amount) > 0)) {
        return res.status(400).json({ message: 'Amount must be greater than zero.' });
      }
      expense.amount = Number(req.body.amount);
    }
    if (req.body.expenseDate) {
      expense.expenseDate = new Date(req.body.expenseDate);
      expense.monthYear = formatMonthYear(expense.expenseDate);
    }
    if (req.body.paymentMethod) expense.paymentMethod = req.body.paymentMethod;

    if (req.file) {
      expense.receiptStoragePath = path.relative(UPLOADS_ROOT, req.file.path);
      expense.receiptOriginalName = req.file.originalname;
      expense.receiptUrl = `/api/expenses/${expense._id}/receipt`;
    }

    const action = req.body.action; // 'resubmit' | 'submit' | 'draft'
    const wasRejected = expense.status === 'Rejected';
    if (action === 'resubmit' || (wasRejected && action !== 'draft')) {
      expense.status = 'Resubmitted';
      expense.submittedAt = new Date();
      expense.rejectionReason = '';
    } else if (action === 'submit') {
      expense.status = 'Pending';
      expense.submittedAt = new Date();
    }

    await expense.save();

    if (['Pending', 'Resubmitted'].includes(expense.status)) {
      const admins = await User.find({ role: 'Admin', isActive: true }).select('_id');
      await createAndEmitNotification({
        userIds: admins.map((a) => a._id).filter((id) => id.toString() !== req.user._id.toString()),
        title: expense.status === 'Resubmitted' ? 'Expense Resubmitted' : 'New Expense Awaiting Approval',
        message: `${req.user.name} ${expense.status === 'Resubmitted' ? 'resubmitted' : 'submitted'} "${expense.description}" (₹${expense.amount}).`,
        type: 'system',
        relatedProject: expense.projectId,
      });

      await logActivity({
        user: req.user,
        projectId: expense.projectId,
        action: expense.status === 'Resubmitted' ? 'expense_resubmitted' : 'expense_submitted',
        description: `${req.user.name} ${expense.status.toLowerCase()} expense "${expense.description}" (₹${expense.amount})`,
      });
    }

    return res.json({ expense });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin approves or rejects an expense (rejection requires mandatory rejectionReason).
 */
async function updateExpenseStatus(req, res, next) {
  try {
    const nextStatus = normalizeStatus(req.body.status);
    const rejectionReason = String(req.body.rejectionReason || '').trim();

    if (!['Approved', 'Rejected'].includes(nextStatus)) {
      return res.status(400).json({ message: 'Admin status update must be Approved or Rejected.' });
    }
    if (nextStatus === 'Rejected' && !rejectionReason) {
      return res.status(400).json({ message: 'A rejection reason is mandatory when rejecting an expense.' });
    }

    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ message: 'Expense not found.' });

    if (expense.status === 'Approved') {
      return res.status(403).json({ message: 'Already approved expenses cannot be modified.' });
    }

    expense.status = nextStatus;
    expense.approvedBy = req.user._id;
    expense.approvedAt = new Date();
    expense.rejectionReason = nextStatus === 'Rejected' ? rejectionReason : '';
    await expense.save();

    await createAndEmitNotification({
      userIds: [expense.developerId || expense.employee].filter(Boolean),
      title: `Expense ${nextStatus}`,
      message:
        nextStatus === 'Approved'
          ? `Your expense "${expense.description}" (₹${expense.amount}) was approved by Admin.`
          : `Your expense "${expense.description}" (₹${expense.amount}) was rejected. Reason: ${rejectionReason}`,
      type: 'system',
      relatedProject: expense.projectId,
    });

    await logActivity({
      user: req.user,
      projectId: expense.projectId,
      action: `expense_${nextStatus.toLowerCase()}`,
      description: `Admin ${nextStatus.toLowerCase()} expense "${expense.description}" (₹${expense.amount})${
        rejectionReason ? ` — Reason: ${rejectionReason}` : ''
      }`,
    });

    const populated = await Expense.findById(expense._id)
      .populate('projectId', 'name projectId clientName')
      .populate('developerId', 'name email role')
      .populate('approvedBy', 'name email');

    return res.json({ expense: populated });
  } catch (err) {
    next(err);
  }
}

async function getExpenseReceipt(req, res, next) {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense || !expense.receiptStoragePath) {
      return res.status(404).json({ message: 'Receipt not found.' });
    }

    const isOwner = expense.developerId?.toString() === req.user._id.toString();
    if (req.user.role !== 'Admin' && !isOwner) {
      return res.status(403).json({ message: 'Access denied to this receipt.' });
    }

    const fullPath = resolveSafeUploadPath(expense.receiptStoragePath);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Receipt file missing on storage.' });
    }

    if (req.query.inline === 'true') {
      return res.sendFile(fullPath);
    }
    return res.download(fullPath, expense.receiptOriginalName || 'receipt');
  } catch (err) {
    next(err);
  }
}

async function importExpenses(req, res, next) {
  try {
    const { rows = [] } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'No expense rows provided for import.' });
    }

    const projects = await Project.find({});
    const imported = [];

    for (const raw of rows) {
      const projName = String(raw.project || raw.PROJECT || raw.projectName || '').trim();
      const description = String(raw.description || raw.DESCRIPTION || '').trim();
      const amountVal = Number(String(raw.amount || raw.AMOUNT || '0').replace(/[^0-9.-]/g, ''));
      if (!projName || !description || !(amountVal > 0)) continue;

      let project = projects.find((p) => p.name.toLowerCase() === projName.toLowerCase());
      if (!project && req.user.role === 'Admin') {
        project = await Project.create({
          name: projName,
          description: `Imported project from Expense Tracker (${projName})`,
          clientName: String(raw.client || raw.CLIENT || '').trim(),
          startDate: new Date(),
          expectedEndDate: new Date(Date.now() + 30 * 86400000),
          projectManager: req.user._id,
          teamMembers: [req.user._id],
          status: 'In Progress',
          totalBudget: Number(String(raw.budget || raw.totalBudget || '0').replace(/[^0-9.-]/g, '')) || 0,
          createdBy: req.user._id,
        });
        projects.push(project);
      }
      if (!project) continue;

      const status = normalizeStatus(raw.status || raw.STATUS || 'Pending');
      const created = await Expense.create({
        developerId: req.user._id,
        employee: req.user._id,
        employeeName: String(raw.employee || raw.EMPLOYEE || req.user.name).trim(),
        projectId: project._id,
        projectName: project.name,
        monthYear: String(raw.monthYear || raw['MONTH & YEAR'] || formatMonthYear()).trim(),
        category: String(raw.category || raw.CATEGORY || 'Other').trim(),
        description,
        amount: amountVal,
        currency: 'INR',
        status,
        approvedBy: status === 'Approved' ? req.user._id : null,
        approvedAt: status === 'Approved' ? new Date() : null,
        createdBy: req.user._id,
      });
      imported.push(created);
    }

    return res.status(201).json({
      message: `Imported ${imported.length} expense record(s) successfully.`,
      count: imported.length,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteExpense(req, res, next) {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ message: 'Expense not found.' });
    if (expense.status === 'Approved') {
      return res.status(403).json({ message: 'Approved expenses cannot be deleted.' });
    }
    const isOwner = expense.developerId?.toString() === req.user._id.toString();
    if (req.user.role !== 'Admin' && !(isOwner && expense.status === 'Draft')) {
      return res.status(403).json({ message: 'Only Admin or Draft owner can delete this expense.' });
    }
    await expense.deleteOne();
    return res.json({ message: 'Expense deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getExpenses,
  extractVoiceExpense,
  createExpense,
  updateExpense,
  updateExpenseStatus,
  getExpenseReceipt,
  importExpenses,
  deleteExpense,
  EXPENSE_STATUSES,
};
