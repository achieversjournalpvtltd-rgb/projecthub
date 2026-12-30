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
