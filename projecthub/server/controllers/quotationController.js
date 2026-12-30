const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Quotation } = require('../models/Quotation');
const { Project } = require('../models/Project');
const { User } = require('../models/User');
const { getAuthorizedProjectFilter, canAccessProject } = require('../middleware/auth');
const { UPLOADS_ROOT, resolveSafeUploadPath } = require('../middleware/upload');
const { extractQuotationPdf } = require('../services/pdfQuotationExtractor');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

const TEMP_QUOTATION_DIR = path.resolve(UPLOADS_ROOT, 'quotations/_pending');

async function getQuotations(req, res, next) {
  try {
    const { status, projectId, search = '', startDate, endDate } = req.query;
    const authorizedProjects = await Project.find(
      getAuthorizedProjectFilter(req.user, req.activeCompanyId)
    ).select('_id');
    const allowedIds = authorizedProjects.map((p) => p._id);
    let query =
      req.user.role === 'Admin' || req.user.role === 'Super Admin'
        ? { projectId: { $in: allowedIds } }
        : {
            $or: [{ projectId: { $in: allowedIds } }, { createdBy: req.user._id }],
          };

    if (status) query.status = status;
    if (projectId) query.projectId = projectId;
    if (search.trim()) {
      const rx = new RegExp(search.trim(), 'i');
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { quotationNumber: rx },
            { clientName: rx },
            { projectName: rx },
            { originalName: rx },
          ],
        },
      ];
    }
    if (startDate || endDate) {
      query.uploadedAt = {};
      if (startDate) query.uploadedAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.uploadedAt.$lte = end;
      }
    }

    const quotations = await Quotation.find(query)
      .populate('projectId', 'name projectId clientName')
      .populate('createdBy', 'name email role')
      .populate('reviewedBy', 'name email')
      .sort({ uploadedAt: -1, createdAt: -1 });

    return res.json({ quotations });
  } catch (err) {
    next(err);
  }
}

/**
 * Step 1: Upload PDF, check duplicate hash, extract structured data via pdf-parse / OCR,
 * save temporary PDF for inline preview, and return extracted fields WITHOUT saving to DB.
 */
async function extractQuotationFromPdf(req, res, next) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Please upload a valid PDF quotation file.' });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.pdf' && req.file.mimetype !== 'application/pdf') {
      return res.status(400).json({ message: 'Only PDF files are supported for automatic extraction.' });
    }

    const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const existingDuplicate = await Quotation.findOne({ fileHash }).select(
      'quotationNumber clientName totalAmount currency status uploadedAt'
    );

    fs.mkdirSync(TEMP_QUOTATION_DIR, { recursive: true });
    const safeOriginal = path.basename(req.file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    const tempFileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeOriginal}`;
    const tempPath = path.resolve(TEMP_QUOTATION_DIR, tempFileName);
    fs.writeFileSync(tempPath, req.file.buffer);

    const extracted = await extractQuotationPdf(req.file.buffer);

    return res.json({
      tempFileName,
      originalName: req.file.originalname,
      fileSize: req.file.size,
      fileHash,
      duplicateQuotation: existingDuplicate || null,
      extracted,
    });
  } catch (err) {
    next(err);
  }
}

async function getTempQuotationPdf(req, res, next) {
  try {
    const safeName = path.basename(req.params.tempName || '');
    if (!safeName) return res.status(400).json({ message: 'Invalid temp file name.' });
    const fullPath = resolveSafeUploadPath(path.join('quotations/_pending', safeName));
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Temporary PDF preview expired or not found.' });
    }
    return res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
}

/**
 * Step 2: Save confirmed quotation data + PDF file into MongoDB.
 */
async function createQuotation(req, res, next) {
  try {
    const {
      projectId,
      quotationNumber,
      clientName = '',
      quotationDate,
      validUntil,
      projectName = '',
      description = '',
      quantity = 1,
      unitPrice = 0,
      subTotal = 0,
      taxAmount = 0,
      discount = 0,
      totalAmount = 0,
      currency = 'INR',
      extractionStatus = 'Not Extracted',
      uncertainFields = [],
      notes = '',
      status = 'Approved',
      tempFileName = '',
      originalName = '',
      fileHash = '',
      fileSize = 0,
    } = req.body;

    let finalStorageLocation = '';
    let finalFileName = '';
    let finalOriginalName = originalName;
    let finalFileSize = Number(fileSize) || 0;
    let finalHash = fileHash;
    let finalFileType = '.pdf';

    if (req.file) {
      finalStorageLocation = path.relative(UPLOADS_ROOT, req.file.path);
      finalFileName = req.file.filename;
      finalOriginalName = req.file.originalname;
      finalFileSize = req.file.size;
      finalFileType = path.extname(req.file.originalname).toLowerCase();
      if (!finalHash) {
        finalHash = crypto.createHash('sha256').update(fs.readFileSync(req.file.path)).digest('hex');
      }
    } else if (tempFileName) {
      const safeTemp = path.basename(tempFileName);
      const srcPath = resolveSafeUploadPath(path.join('quotations/_pending', safeTemp));
      if (!fs.existsSync(srcPath)) {
        return res.status(400).json({ message: 'Uploaded PDF session expired. Please re-upload the PDF.' });
      }
      const destDir = path.resolve(UPLOADS_ROOT, 'quotations', projectId || 'general');
      fs.mkdirSync(destDir, { recursive: true });
      const destPath = path.resolve(destDir, safeTemp);
      fs.renameSync(srcPath, destPath);
      finalStorageLocation = path.relative(UPLOADS_ROOT, destPath);
      finalFileName = safeTemp;
      finalOriginalName = finalOriginalName || safeTemp;
      finalFileSize = finalFileSize || fs.statSync(destPath).size;
    } else {
      return res.status(400).json({ message: 'Please upload a quotation PDF file.' });
    }

    // Prevent duplicate quotation records for the exact same PDF
    if (finalHash) {
      const duplicate = await Quotation.findOne({ fileHash: finalHash });
      if (duplicate) {
        return res.status(409).json({
          message: `This PDF has already been saved as quotation ${duplicate.quotationNumber}. Duplicate records are not allowed.`,
        });
      }
    }

    let project = null;
    if (projectId) {
      project = await Project.findById(projectId);
      if (!project) return res.status(404).json({ message: 'Linked project not found.' });
      if (!canAccessProject(req.user, project)) {
        return res.status(403).json({
          message: 'Access denied: you are not assigned to this project.',
        });
      }
    }

    const parsedItems =
      description && String(description).trim()
        ? [
            {
              description: String(description).trim(),
              quantity: Math.max(1, Number(quantity) || 1),
              unitPrice: Math.max(0, Number(unitPrice) || 0),
              amount: Math.max(1, Number(quantity) || 1) * Math.max(0, Number(unitPrice) || 0),
            },
          ]
        : [];

    const finalStatus =
      req.user.role === 'Admin' && ['Draft', 'Pending Approval', 'Approved', 'Rejected'].includes(status)
        ? status
        : status === 'Draft'
        ? 'Draft'
        : 'Pending Approval';

    const quotation = await Quotation.create({
      quotationNumber: quotationNumber ? String(quotationNumber).trim() : undefined,
      projectId: project ? project._id : null,
      projectName: project ? project.name : String(projectName || '').trim(),
      clientName: (clientName || project?.clientName || '').trim(),
      quotationDate: quotationDate ? new Date(quotationDate) : null,
      validUntil: validUntil ? new Date(validUntil) : null,
      fileName: finalFileName,
      originalName: finalOriginalName,
      fileType: finalFileType,
      fileSize: finalFileSize,
      fileHash: finalHash,
      storageLocation: finalStorageLocation,
      items: parsedItems,
      subTotal: Number(subTotal) || 0,
      taxAmount: Number(taxAmount) || 0,
      discount: Number(discount) || 0,
      totalAmount: Number(totalAmount) || 0,
      currency,
      extractionStatus,
      confirmationStatus: 'Confirmed',
      uncertainFields: Array.isArray(uncertainFields) ? uncertainFields : [],
      notes: String(notes || '').trim(),
      status: finalStatus,
      uploadedAt: new Date(),
      createdBy: req.user._id,
      createdByName: req.user.name,
      submittedAt: finalStatus === 'Pending Approval' ? new Date() : null,
      reviewedBy: finalStatus === 'Approved' ? req.user._id : null,
      reviewedAt: finalStatus === 'Approved' ? new Date() : null,
    });

    quotation.fileUrl = `/api/quotations/${quotation._id}/file`;
    await quotation.save();

    if (finalStatus === 'Approved' && quotation.projectId) {
      await Project.findByIdAndUpdate(quotation.projectId, {
        ...(quotation.clientName ? { clientName: quotation.clientName } : {}),
        ...(quotation.totalAmount > 0 ? { totalBudget: quotation.totalAmount } : {}),
        'quotation.amount': quotation.totalAmount,
        'quotation.currency': quotation.currency,
        'quotation.status': 'Approved',
        'quotation.referenceId': quotation.quotationNumber,
      });
    } else if (finalStatus === 'Pending Approval') {
      if (quotation.projectId) {
        await Project.findByIdAndUpdate(quotation.projectId, {
          'quotation.status': 'Sent',
          'quotation.referenceId': quotation.quotationNumber,
          ...(quotation.totalAmount > 0 ? { 'quotation.amount': quotation.totalAmount } : {}),
          'quotation.currency': quotation.currency,
        });
      }
      const admins = await User.find({ role: 'Admin', isActive: true }).select('_id');
      await createAndEmitNotification({
        userIds: admins.map((a) => a._id).filter((id) => id.toString() !== req.user._id.toString()),
        title: 'Quotation PDF Sent for Approval',
        message: `${req.user.name} uploaded quotation ${quotation.quotationNumber} (${quotation.currency} ${quotation.totalAmount}) for Admin approval.`,
        type: 'system',
        relatedProject: quotation.projectId,
      });
    }

    await logActivity({
      user: req.user,
      projectId: quotation.projectId,
      action: 'quotation_confirmed',
      description: `Confirmed & saved quotation ${quotation.quotationNumber} (${quotation.currency} ${quotation.totalAmount}) from "${quotation.originalName}"`,
    });

    const populated = await Quotation.findById(quotation._id)
      .populate('projectId', 'name projectId clientName')
      .populate('createdBy', 'name email role');

    return res.status(201).json({ quotation: populated });
  } catch (err) {
    next(err);
  }
}

async function updateQuotation(req, res, next) {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ message: 'Quotation not found.' });

    const {
      quotationNumber,
      clientName,
      projectId,
      projectName,
      quotationDate,
      validUntil,
      description,
      quantity,
      unitPrice,
      subTotal,
      taxAmount,
      discount,
      totalAmount,
      currency,
      status,
      notes,
    } = req.body;

    if (quotationNumber) quotation.quotationNumber = String(quotationNumber).trim();
    if (clientName !== undefined) quotation.clientName = String(clientName).trim();
    if (projectId !== undefined) {
      if (projectId) {
        const proj = await Project.findById(projectId);
        if (!proj) return res.status(404).json({ message: 'Project not found.' });
        quotation.projectId = proj._id;
        quotation.projectName = proj.name;
      } else {
        quotation.projectId = null;
        quotation.projectName = projectName || '';
      }
    } else if (projectName !== undefined) {
      quotation.projectName = projectName;
    }

    if (quotationDate !== undefined) quotation.quotationDate = quotationDate ? new Date(quotationDate) : null;
    if (validUntil !== undefined) quotation.validUntil = validUntil ? new Date(validUntil) : null;
    if (description !== undefined) {
      quotation.items = [
        {
          description: String(description).trim() || 'Quotation Item',
          quantity: Math.max(1, Number(quantity) || 1),
          unitPrice: Math.max(0, Number(unitPrice) || 0),
          amount: Math.max(1, Number(quantity) || 1) * Math.max(0, Number(unitPrice) || 0),
        },
      ];
    }
    if (subTotal !== undefined) quotation.subTotal = Number(subTotal) || 0;
    if (taxAmount !== undefined) quotation.taxAmount = Number(taxAmount) || 0;
    if (discount !== undefined) quotation.discount = Number(discount) || 0;
    if (totalAmount !== undefined) quotation.totalAmount = Number(totalAmount) || 0;
    if (currency) quotation.currency = currency;
    if (status && ['Draft', 'Pending Approval', 'Approved', 'Rejected'].includes(status)) {
      quotation.status = status;
    }
    if (notes !== undefined) quotation.notes = String(notes).trim();

    await quotation.save();

    await logActivity({
      user: req.user,
      projectId: quotation.projectId,
      action: 'quotation_updated',
      description: `Updated quotation ${quotation.quotationNumber} (${quotation.currency} ${quotation.totalAmount})`,
    });

    const populated = await Quotation.findById(quotation._id)
      .populate('projectId', 'name projectId clientName')
      .populate('createdBy', 'name email role');

    return res.json({ quotation: populated });
  } catch (err) {
    next(err);
  }
}

async function getQuotationFile(req, res, next) {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation || !quotation.storageLocation) {
      return res.status(404).json({ message: 'Quotation file not found.' });
    }

    if (req.user.role !== 'Admin') {
      const isCreator = quotation.createdBy?.toString() === req.user._id.toString();
      let hasProjectAccess = false;
      if (quotation.projectId) {
        const project = await Project.findById(quotation.projectId);
        hasProjectAccess = canAccessProject(req.user, project);
      }
      if (!isCreator && !hasProjectAccess) {
        return res.status(403).json({ message: 'Access denied to this quotation file.' });
      }
    }

    const fullPath = resolveSafeUploadPath(quotation.storageLocation);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Quotation file missing on storage.' });
    }

    if (req.query.inline === 'true') {
      return res.sendFile(fullPath);
    }
    return res.download(fullPath, quotation.originalName || 'quotation.pdf');
  } catch (err) {
    next(err);
  }
}

async function reviewQuotation(req, res, next) {
  try {
    const { status, reviewNotes = '' } = req.body;
    if (!['Approved', 'Rejected', 'Pending Approval'].includes(status)) {
      return res.status(400).json({ message: 'Invalid quotation status.' });
    }

    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ message: 'Quotation not found.' });

    if (status === 'Pending Approval') {
      if (quotation.createdBy.toString() !== req.user._id.toString() && req.user.role !== 'Admin') {
        return res.status(403).json({ message: 'Permission denied.' });
      }
      quotation.status = 'Pending Approval';
      quotation.submittedAt = new Date();
      await quotation.save();

      const admins = await User.find({ role: 'Admin', isActive: true }).select('_id');
      await createAndEmitNotification({
        userIds: admins.map((a) => a._id),
        title: 'Quotation Sent for Approval',
        message: `${req.user.name} submitted quotation ${quotation.quotationNumber} for approval.`,
        type: 'system',
        relatedProject: quotation.projectId,
      });

      return res.json({ quotation });
    }

    if (req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'Only Admin can approve or reject quotations.' });
    }

    quotation.status = status;
    quotation.reviewedBy = req.user._id;
    quotation.reviewedAt = new Date();
    quotation.reviewNotes = reviewNotes.trim();
    await quotation.save();

    if (status === 'Approved' && quotation.projectId) {
      const project = await Project.findById(quotation.projectId);
      if (project) {
        project.clientName = quotation.clientName || project.clientName;
        if (!project.totalBudget || project.totalBudget === 0) {
          project.totalBudget = quotation.totalAmount;
        }
        project.quotation = {
          ...project.quotation,
          amount: quotation.totalAmount,
          currency: quotation.currency,
          status: 'Approved',
          validUntil: quotation.validUntil,
          referenceId: quotation.quotationNumber,
          notes: quotation.notes || project.quotation?.notes || '',
        };
        await project.save();
      }
    } else if (status === 'Rejected' && quotation.projectId) {
      const project = await Project.findById(quotation.projectId);
      if (project) {
        project.quotation = {
          ...project.quotation,
          status: 'Rejected',
          referenceId: quotation.quotationNumber,
        };
        await project.save();
      }
    }

    await createAndEmitNotification({
      userIds: [quotation.createdBy],
      title: `Quotation ${status}`,
      message: `Admin ${status.toLowerCase()} quotation ${quotation.quotationNumber}.`,
      type: 'system',
      relatedProject: quotation.projectId,
    });

    await logActivity({
      user: req.user,
      projectId: quotation.projectId,
      action: 'quotation_reviewed',
      description: `${status} quotation ${quotation.quotationNumber} (${quotation.currency} ${quotation.totalAmount})`,
    });

    const populated = await Quotation.findById(quotation._id)
      .populate('projectId', 'name projectId clientName')
      .populate('createdBy', 'name email role')
      .populate('reviewedBy', 'name email');

    return res.json({ quotation: populated });
  } catch (err) {
    next(err);
  }
}

async function deleteQuotation(req, res, next) {
  try {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation) return res.status(404).json({ message: 'Quotation not found.' });

    try {
      if (quotation.storageLocation) {
        const fullPath = resolveSafeUploadPath(quotation.storageLocation);
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      }
    } catch {
      // ignore cleanup errors
    }

    await quotation.deleteOne();
    await logActivity({
      user: req.user,
      projectId: quotation.projectId,
      action: 'quotation_deleted',
      description: `Deleted quotation ${quotation.quotationNumber}`,
    });
    return res.json({ message: 'Quotation deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getQuotations,
  extractQuotationFromPdf,
  getTempQuotationPdf,
  createQuotation,
  updateQuotation,
  getQuotationFile,
  reviewQuotation,
  deleteQuotation,
};
