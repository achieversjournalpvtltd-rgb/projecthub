const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    employeeName: {
      type: String,
      trim: true,
      default: '',
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    checkIn: {
      type: Date,
      default: null,
    },
    checkOut: {
      type: Date,
      default: null,
    },
    workMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    selfieUrl: {
      type: String,
      default: '',
    },
    selfieStoragePath: {
      type: String,
      default: '',
    },
    checkOutSelfieUrl: {
      type: String,
      default: '',
    },
    checkOutSelfieStoragePath: {
      type: String,
      default: '',
    },
    checkOutGpsLatitude: {
      type: Number,
      default: null,
    },
    checkOutGpsLongitude: {
      type: Number,
      default: null,
    },
    checkOutGpsAccuracy: {
      type: Number,
      default: null,
    },
    gpsLatitude: {
      type: Number,
      default: null,
    },
    gpsLongitude: {
      type: Number,
      default: null,
    },
    gpsAccuracy: {
      type: Number,
      default: null,
    },
    gpsTimestamp: {
      type: Date,
      default: null,
    },
    locationDistanceMeters: {
      type: Number,
      default: null,
    },
    locationVerificationStatus: {
      type: String,
      enum: ['Verified', 'Outside Radius', 'Flagged', 'Not Configured'],
      default: 'Not Configured',
    },
    isLate: {
      type: Boolean,
      default: false,
      index: true,
    },
    lateMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    lateWarningMessage: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['Present', 'Late', 'Half Day', 'Absent', 'Leave'],
      default: 'Present',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    correctionRequest: {
      requested: { type: Boolean, default: false },
      requestedCheckIn: { type: Date, default: null },
      requestedCheckOut: { type: Date, default: null },
      reason: { type: String, trim: true, default: '' },
      status: {
        type: String,
        enum: ['None', 'Pending', 'Approved', 'Rejected'],
        default: 'None',
      },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      reviewNote: { type: String, trim: true, default: '' },
    },
  },
  { timestamps: true }
);

attendanceSchema.index({ userId: 1, date: 1 }, { unique: true });

module.exports = {
  Attendance: mongoose.model('Attendance', attendanceSchema),
};
