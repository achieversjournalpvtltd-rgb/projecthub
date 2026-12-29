const mongoose = require('mongoose');
const crypto = require('crypto');

const INVOICE_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Rejected'];

const invoiceItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    unitPrice: { type: Number, required: true, min: 0, default: 0 },
    amount: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      unique: true,
      index: true,
      trim: true,
    },
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    employeeName: { type: String, required: true, trim: true },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project is required'],
      index: true,
    },
    projectName: { type: String, trim: true, default: '' },
    clientName: { type: String, trim: true, default: '' },
    monthYear: { type: String, trim: true, default: '' },
    items: {
      type: [invoiceItemSchema],
      default: [],
    },
    subTotal: { type: Number, min: 0, default: 0 },
    taxPercent: { type: Number, min: 0, max: 100, default: 0 },
    taxAmount: { type: Number, min: 0, default: 0 },
    totalAmount: { type: Number, min: 0, default: 0 },
    currency: { type: String, default: 'INR', trim: true },
    dueDate: { type: Date, default: null },
    notes: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: INVOICE_STATUSES,
      default: 'Pending Approval',
      index: true,
    },
    submittedAt: { type: Date, default: Date.now },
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

invoiceSchema.pre('validate', function ensureInvoiceTotals(next) {
  if (!this.invoiceNumber) {
    this.invoiceNumber = `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }
  const items = this.items || [];
  let sub = 0;
  items.forEach((item) => {
    item.amount = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
    sub += item.amount;
  });
  if (items.length > 0) {
    this.subTotal = sub;
  }
  const taxPct = Number(this.taxPercent) || 0;
  this.taxAmount = Math.round(((this.subTotal * taxPct) / 100) * 100) / 100;
  this.totalAmount = Math.round((this.subTotal + this.taxAmount) * 100) / 100;
  next();
});

module.exports = {
  Invoice: mongoose.model('Invoice', invoiceSchema),
  INVOICE_STATUSES,
};
