const mongoose = require('mongoose');
const crypto = require('crypto');

const LIFECYCLE_STAGE_NAMES = [
  'Project Initiation',
  'Requirement Gathering',
  'Requirement Analysis',
  'UI/UX Designing',
  'Development',
  'Testing',
  'Bug Fixing',
  'Deployment',
  'Maintenance',
  'Project Completion',
];

const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const PROJECT_STATUSES = ['Not Started', 'Planning', 'In Progress', 'On Hold', 'Completed'];
const PROJECT_TYPES = ['Project', 'Workshop / Educational Program'];
const STAGE_STATUSES = ['Not Started', 'In Progress', 'Completed', 'Delayed'];
const QUOTATION_STATUSES = ['Draft', 'Sent', 'Approved', 'Rejected'];

const stageSchema = new mongoose.Schema(
  {
    order: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: STAGE_STATUSES,
      default: 'Not Started',
    },
    startDate: { type: Date, default: null },
    expectedEndDate: { type: Date, default: null },
    completionDate: { type: Date, default: null },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    notes: { type: String, trim: true, default: '' },
  },
  { _id: true }
);

const noteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const projectSchema = new mongoose.Schema(
  {
    projectId: {
      type: String,
      unique: true,
      index: true,
      trim: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      maxlength: [140, 'Project name cannot exceed 140 characters'],
    },
    description: {
      type: String,
      required: [true, 'Project description is required'],
      trim: true,
      maxlength: [4000, 'Description cannot exceed 4000 characters'],
    },
    objectives: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      trim: true,
      default: 'Web Application',
    },
    projectType: {
      type: String,
      enum: PROJECT_TYPES,
      default: 'Project',
      index: true,
    },
    clientName: {
      type: String,
      trim: true,
      default: '',
    },
    totalBudget: {
      type: Number,
      min: 0,
      default: 0,
    },
    technologies: {
      type: [String],
      default: [],
    },
    startDate: {
      type: Date,
      required: [true, 'Project start date is required'],
    },
    expectedEndDate: {
      type: Date,
      required: [true, 'Expected completion date is required'],
    },
    actualEndDate: {
      type: Date,
      default: null,
    },
    projectManager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Project Manager is required'],
      index: true,
    },
    teamMembers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    priority: {
      type: String,
      enum: PROJECT_PRIORITIES,
      default: 'Medium',
      index: true,
    },
    status: {
      type: String,
      enum: PROJECT_STATUSES,
      default: 'Planning',
      index: true,
    },
    progress: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    stages: {
      type: [stageSchema],
      default: [],
    },
    notes: {
      type: [noteSchema],
      default: [],
    },
    quotation: {
      amount: { type: Number, min: 0, default: 0 },
      currency: { type: String, default: 'INR', trim: true },
      status: { type: String, enum: QUOTATION_STATUSES, default: 'Draft' },
      validUntil: { type: Date, default: null },
      referenceId: { type: String, trim: true, default: '' },
      zohoEstimateId: { type: String, trim: true, default: '' },
      source: { type: String, enum: ['Manual', 'Zoho Books'], default: 'Manual' },
      notes: { type: String, trim: true, default: '' },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

projectSchema.index({ teamMembers: 1 });
projectSchema.index({ expectedEndDate: 1 });

function buildDefaultStages(startDate, expectedEndDate, defaultAssignee = null, stageNames = null) {
  const names = Array.isArray(stageNames) && stageNames.length > 0 ? stageNames : LIFECYCLE_STAGE_NAMES;
  const start = startDate ? new Date(startDate).getTime() : Date.now();
  const end = expectedEndDate ? new Date(expectedEndDate).getTime() : start + 30 * 86400000;
  const span = Math.max(end - start, names.length * 86400000);
  const step = span / names.length;

  return names.map((name, idx) => ({
    order: idx + 1,
    name,
    status: idx === 0 ? 'In Progress' : 'Not Started',
    startDate: new Date(start + step * idx),
    expectedEndDate: new Date(start + step * (idx + 1)),
    completionDate: null,
    assignedTo: defaultAssignee,
    progress: 0,
    notes: '',
  }));
}

projectSchema.pre('validate', function ensureDefaults(next) {
  if (!this.projectId) {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    this.projectId = `PRJ-${suffix}`;
  }
  if (!this.stages || this.stages.length === 0) {
    this.stages = buildDefaultStages(this.startDate, this.expectedEndDate, this.projectManager);
  }
  next();
});

projectSchema.pre('save', function recalculateProgress(next) {
  if (this.stages && this.stages.length > 0) {
    const total = this.stages.reduce((acc, s) => {
      if (s.status === 'Completed') return acc + 100;
      return acc + (Number(s.progress) || 0);
    }, 0);
    this.progress = Math.round(total / this.stages.length);
  }
  if (this.status === 'Completed') {
    this.progress = 100;
    if (!this.actualEndDate) {
      this.actualEndDate = new Date();
    }
  }
  next();
});

projectSchema.virtual('isDelayed').get(function getIsDelayed() {
  const now = new Date();
  if (this.status === 'Completed') {
    return Boolean(this.actualEndDate && this.expectedEndDate && new Date(this.actualEndDate) > new Date(this.expectedEndDate));
  }
  return Boolean(this.expectedEndDate && now > new Date(this.expectedEndDate));
});

projectSchema.virtual('delayedDays').get(function getDelayedDays() {
  if (!this.expectedEndDate) return 0;
  const compareDate = this.status === 'Completed' && this.actualEndDate ? new Date(this.actualEndDate) : new Date();
  const diff = compareDate.getTime() - new Date(this.expectedEndDate).getTime();
  return diff > 0 ? Math.ceil(diff / 86400000) : 0;
});

projectSchema.virtual('remainingDays').get(function getRemainingDays() {
  if (!this.expectedEndDate || this.status === 'Completed') return 0;
  const diff = new Date(this.expectedEndDate).getTime() - Date.now();
  return diff > 0 ? Math.ceil(diff / 86400000) : 0;
});

module.exports = {
  Project: mongoose.model('Project', projectSchema),
  LIFECYCLE_STAGE_NAMES,
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  STAGE_STATUSES,
  QUOTATION_STATUSES,
  buildDefaultStages,
};
