const mongoose = require('mongoose');
const crypto = require('crypto');

const QUOTATION_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Rejected'];
const EXTRACTION_STATUSES = [
  'Not Extracted',
  'Extracted (Text)',
  'Extracted (OCR)',
  'Needs Review',
  'Failed',
];
const CONFIRMATION_STATUSES = ['Unconfirmed', 'Confirmed'];

const lineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    unitPrice: { type: Number, required: true, min: 0, default: 0 },
    amount: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: true }
);

const quotationSchema = new mongoose.Schema(
  {
    quotationNumber: {
      type: String,
      unique: true,
      index: true,
      trim: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
      index: true,
    },
    projectName: {
      type: String,
      trim: true,
      default: '',
    },
    clientName: {
      type: String,
      trim: true,
      default: '',
    },
    clientEmail: {
      type: String,
      trim: true,
      default: '',
    },
    quotationDate: {
      type: Date,
      default: null,
    },
    validUntil: {
      type: Date,
      default: null,
    },
    fileName: { type: String, default: '' },
    originalName: { type: String, default: '' },
    fileType: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    fileHash: { type: String, default: '', index: true },
    storageLocation: { type: String, default: '' },
    fileUrl: { type: String, default: '' },
    items: {
      type: [lineItemSchema],
      default: [],
    },
    subTotal: { type: Number, min: 0, default: 0 },
    taxPercent: { type: Number, min: 0, max: 100, default: 0 },
    taxAmount: { type: Number, min: 0, default: 0 },
    discount: { type: Number, min: 0, default: 0 },
    totalAmount: { type: Number, min: 0, default: 0 },
    currency: { type: String, default: 'INR', trim: true },
    extractionStatus: {
      type: String,
      enum: EXTRACTION_STATUSES,
      default: 'Not Extracted',
    },
    confirmationStatus: {
      type: String,
      enum: CONFIRMATION_STATUSES,
      default: 'Confirmed',
    },
    uncertainFields: {
      type: [String],
      default: [],
    },
    notes: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: QUOTATION_STATUSES,
      default: 'Draft',
      index: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdByName: { type: String, default: '' },
    submittedAt: { type: Date, default: null },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    reviewNotes: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

quotationSchema.pre('validate', function ensureQuotationTotals(next) {
  if (!this.quotationNumber) {
    this.quotationNumber = `QT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }
  const items = this.items || [];
  let sub = 0;
  items.forEach((item) => {
    item.amount = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
    sub += item.amount;
  });
  if (items.length > 0 && !(Number(this.subTotal) > 0)) {
    this.subTotal = sub;
  }
  const taxPct = Number(this.taxPercent) || 0;
  if (!(Number(this.taxAmount) > 0) && taxPct > 0) {
    this.taxAmount = Math.round(((this.subTotal * taxPct) / 100) * 100) / 100;
  }
  if (!(Number(this.totalAmount) > 0) && (Number(this.subTotal) > 0 || Number(this.taxAmount) > 0)) {
    this.totalAmount = Math.max(
      0,
      Math.round(((Number(this.subTotal) || 0) + (Number(this.taxAmount) || 0) - (Number(this.discount) || 0)) * 100) / 100
    );
  }
  next();
});

module.exports = {
  Quotation: mongoose.model('Quotation', quotationSchema),
  QUOTATION_STATUSES,
  EXTRACTION_STATUSES,
  CONFIRMATION_STATUSES,
};
