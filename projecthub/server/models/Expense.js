const mongoose = require('mongoose');

const EXPENSE_STATUSES = ['Draft', 'Pending', 'Approved', 'Rejected', 'Resubmitted'];
const EXPENSE_CATEGORIES = [
  'Food',
  'Utilities',
  'Software',
  'Travel',
  'Salary',
  'Hardware',
  'Marketing',
  'Operations',
  'Other',
];
const PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Company Account', 'Other'];
const INPUT_METHODS = ['voice', 'manual'];

const expenseSchema = new mongoose.Schema(
  {
    developerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    employeeName: {
      type: String,
      required: [true, 'Developer name is required'],
      trim: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project is required'],
      index: true,
    },
    projectName: {
      type: String,
      trim: true,
      default: '',
    },
    monthYear: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      trim: true,
      default: 'Other',
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: 500,
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0.01, 'Amount must be greater than zero'],
    },
    currency: {
      type: String,
      default: 'INR',
      trim: true,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: 'UPI',
    },
    inputMethod: {
      type: String,
      enum: INPUT_METHODS,
      default: 'manual',
    },
    originalTranscription: {
      type: String,
      trim: true,
      default: '',
    },
    receiptUrl: {
      type: String,
      trim: true,
      default: '',
    },
    receiptStoragePath: {
      type: String,
      trim: true,
      default: '',
    },
    receiptOriginalName: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: EXPENSE_STATUSES,
      default: 'Draft',
      index: true,
    },
    expenseDate: {
      type: Date,
      default: Date.now,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

expenseSchema.index({ expenseDate: -1 });
expenseSchema.index({ developerId: 1, status: 1 });

expenseSchema.pre('validate', function syncDeveloperFields(next) {
  if (!this.developerId && this.employee) {
    this.developerId = this.employee;
  }
  if (!this.employee && this.developerId) {
    this.employee = this.developerId;
  }
  next();
});

module.exports = {
  Expense: mongoose.model('Expense', expenseSchema),
  EXPENSE_STATUSES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  INPUT_METHODS,
};
