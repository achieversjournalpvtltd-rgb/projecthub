const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const USER_ROLES = ['Super Admin', 'Admin', 'Employee', 'Developer'];

const PERMISSION_KEYS = [
  'jobs',
  'employees',
  'attendance',
  'salary',
  'payroll',
  'quotations',
  'expenses',
  'approvals',
  'reports',
];

const DEFAULT_ADMIN_PERMISSIONS = {
  jobs: true,
  employees: true,
  attendance: true,
  salary: true,
  payroll: true,
  quotations: true,
  expenses: true,
  approvals: true,
  reports: true,
};

const DEFAULT_DEVELOPER_PERMISSIONS = {
  jobs: false,
  employees: false,
  attendance: false,
  salary: false,
  payroll: false,
  quotations: false,
  expenses: true,
  approvals: false,
  reports: false,
};

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [5, 'Password must be at least 5 characters'],
      select: false,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'Developer',
      index: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
      index: true,
    },
    permissions: {
      jobs: { type: Boolean, default: false },
      employees: { type: Boolean, default: false },
      attendance: { type: Boolean, default: false },
      salary: { type: Boolean, default: false },
      payroll: { type: Boolean, default: false },
      quotations: { type: Boolean, default: false },
      expenses: { type: Boolean, default: true },
      approvals: { type: Boolean, default: false },
      reports: { type: Boolean, default: false },
    },
    monthlySalary: {
      type: Number,
      min: 0,
      default: 0,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    profileImage: {
      type: String,
      default: '',
    },
    jobTitle: {
      type: String,
      trim: true,
      default: 'Software Engineer',
    },
    department: {
      type: String,
      trim: true,
      default: 'Engineering',
    },
    themePreference: {
      type: String,
      enum: ['dark', 'light'],
      default: 'dark',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = {
  User: mongoose.model('User', userSchema),
  USER_ROLES,
  PERMISSION_KEYS,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_DEVELOPER_PERMISSIONS,
};
