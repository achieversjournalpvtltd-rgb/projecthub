const mongoose = require('mongoose');

const uploadedFileSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true },
    originalName: { type: String, required: true },
    folderPath: { type: String, default: '' },
    relativePath: { type: String, required: true },
    fileType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    storageLocation: { type: String, required: true },
    version: { type: String, default: 'v1.0.0' },
    versionDescription: { type: String, default: '' },
    isZip: { type: Boolean, default: false },
    zipEntries: { type: [String], default: [] },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByName: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const versionSchema = new mongoose.Schema(
  {
    version: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    fileCount: { type: Number, default: 1 },
    totalSize: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByName: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const repositorySchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      unique: true,
      index: true,
    },
    repositoryName: {
      type: String,
      required: true,
      trim: true,
    },
    githubUrl: {
      type: String,
      trim: true,
      default: '',
    },
    githubOwner: {
      type: String,
      trim: true,
      default: '',
    },
    githubRepo: {
      type: String,
      trim: true,
      default: '',
    },
    githubData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    storageLocation: {
      type: String,
      required: true,
    },
    uploadedFiles: {
      type: [uploadedFileSchema],
      default: [],
    },
    versions: {
      type: [versionSchema],
      default: [],
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Repository', repositorySchema);
