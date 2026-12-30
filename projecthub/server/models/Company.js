const mongoose = require('mongoose');

const INDUSTRY_TEMPLATES = [
  'IT & Software',
  'Printing & Manufacturing',
  'Education & Workshops',
  'Construction & Architecture',
  'Creative & Marketing Agency',
  'Consulting & Services',
  'General Business',
];

const DEFAULT_WORKFLOW_BY_INDUSTRY = {
  'IT & Software': [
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
  ],
  'Printing & Manufacturing': [
    'Design',
    'Approval',
    'Printing',
    'Finishing',
    'Quality Check',
    'Delivery',
  ],
  'Education & Workshops': [
    'Topic & Syllabus Planning',
    'Faculty & Venue Booking',
    'Registration & Marketing',
    'Material Preparation',
    'Session Delivery',
    'Assessment & Feedback',
    'Certification & Closure',
  ],
  'Construction & Architecture': [
    'Site Survey',
    'Concept & Blueprint',
    'Approvals & Permits',
    'Foundation & Structure',
    'MEP & Finishing',
    'Inspection',
    'Handover',
  ],
  'Creative & Marketing Agency': [
    'Discovery Brief',
    'Concept & Strategy',
    'Content & Design',
    'Client Review',
    'Revision',
    'Launch & Publishing',
    'Performance Closure',
  ],
  'Consulting & Services': [
    'Kickoff',
    'Discovery',
    'Analysis',
    'Proposal & Review',
    'Execution',
    'Sign-off',
  ],
  'General Business': [
    'Initiation',
    'Planning',
    'Execution',
    'Review & QA',
    'Delivery',
    'Closed',
  ],
};

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    industryType: {
      type: String,
      enum: INDUSTRY_TEMPLATES,
      default: 'General Business',
    },
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    contactPhone: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    brandColor: {
      type: String,
      trim: true,
      default: '#163b76',
    },
    logoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    employeeLimit: {
      type: Number,
      min: 1,
      default: 50,
    },
    status: {
      type: String,
      enum: ['Active', 'Suspended'],
      default: 'Active',
      index: true,
    },
    enabledModules: {
      projects: { type: Boolean, default: true },
      tasks: { type: Boolean, default: true },
      customers: { type: Boolean, default: true },
      attendance: { type: Boolean, default: true },
      payroll: { type: Boolean, default: true },
      expenses: { type: Boolean, default: true },
      quotations: { type: Boolean, default: true },
      approvals: { type: Boolean, default: true },
      repository: { type: Boolean, default: true },
      recycleBin: { type: Boolean, default: true },
    },
    workflowStages: {
      type: [String],
      default: () => [...DEFAULT_WORKFLOW_BY_INDUSTRY['IT & Software']],
    },
    workflowDetails: {
      type: [
        {
          order: { type: Number, required: true },
          name: { type: String, required: true, trim: true },
          description: { type: String, trim: true, default: '' },
          color: { type: String, trim: true, default: '#163b76' },
        },
      ],
      default: [],
    },
    policies: {
      shiftStart: { type: String, default: '09:00' },
      shiftEnd: { type: String, default: '18:00' },
      graceMinutes: { type: Number, default: 10, min: 0 },
      workplaceLabel: { type: String, trim: true, default: '' },
      workplaceLat: { type: Number, default: null },
      workplaceLng: { type: Number, default: null },
      permittedRadiusMeters: { type: Number, default: 200, min: 10, max: 50000 },
      outsideRadiusAction: {
        type: String,
        enum: ['reject', 'flag'],
        default: 'flag',
      },
      payrollDivisor: { type: Number, default: 30, min: 1, max: 31 },
      overtimeHourlyRate: { type: Number, default: 0, min: 0 },
      escalationDays: { type: Number, default: 2, min: 0 },
      currency: { type: String, default: 'INR' },
      workDaysPerWeek: { type: Number, default: 6, min: 1, max: 7 },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = {
  Company: mongoose.model('Company', companySchema),
  INDUSTRY_TEMPLATES,
  DEFAULT_WORKFLOW_BY_INDUSTRY,
};
