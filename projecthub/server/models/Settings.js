const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      default: 'global',
    },
    platformName: {
      type: String,
      default: 'ProjectHub',
      trim: true,
    },
    allowSelfRegistration: {
      type: Boolean,
      default: true,
    },
    defaultRegistrationRole: {
      type: String,
      enum: ['Developer'],
      default: 'Developer',
    },
    maxUploadSizeMB: {
      type: Number,
      default: 25,
      min: 1,
      max: 100,
    },
    deadlineWarningDays: {
      type: Number,
      default: 5,
      min: 1,
      max: 30,
    },
    enableVoiceAssistant: {
      type: Boolean,
      default: true,
    },
    enableAiAssistant: {
      type: Boolean,
      default: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Settings', settingsSchema);
