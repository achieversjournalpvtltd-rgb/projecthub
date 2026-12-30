const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOADS_ROOT = path.resolve(__dirname, '../uploads');

const REPO_ALLOWED_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.html',
  '.css',
  '.scss',
  '.json',
  '.sql',
  '.md',
  '.pdf',
  '.zip',
  '.txt',
]);

const DOC_ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.zip',
  '.txt',
  '.md',
]);

const TASK_ALLOWED_EXTENSIONS = new Set([
  ...DOC_ALLOWED_EXTENSIONS,
  '.js',
  '.jsx',
  '.ts',
  '.py',
  '.json',
  '.css',
  '.html',
]);

const RECEIPT_ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

const SELFIE_ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

const QUOTATION_ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

/**
 * Sanitize folder path to prevent path traversal attacks.
 */
function sanitizeFolderPath(rawPath = '') {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const normalized = rawPath.replace(/\\/g, '/');
  const segments = normalized
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..')
    .map((s) => s.replace(/[^a-zA-Z0-9._-]/g, '_'));
  return segments.join('/');
}

/**
 * Resolve a stored path safely inside UPLOADS_ROOT.
 */
function resolveSafeUploadPath(relativeStoragePath) {
  const resolved = path.resolve(UPLOADS_ROOT, relativeStoragePath);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep) && resolved !== UPLOADS_ROOT) {
    throw new Error('Invalid file path: path traversal blocked.');
  }
  return resolved;
}

function createUploader(subDir, allowedExtensions) {
  const targetRoot = path.resolve(UPLOADS_ROOT, subDir);
  if (!fs.existsSync(targetRoot)) {
    fs.mkdirSync(targetRoot, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const projectKey = (req.params.projectId || req.params.id || 'general').replace(/[^a-zA-Z0-9_-]/g, '');
      const dir = path.resolve(targetRoot, projectKey);
      if (!dir.startsWith(targetRoot)) {
        return cb(new Error('Invalid upload directory'));
      }
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeBase = path
        .basename(file.originalname, ext)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 60);
      const unique = crypto.randomBytes(6).toString('hex');
      cb(null, `${Date.now()}-${unique}-${safeBase}${ext}`);
    },
  });

  const fileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.has(ext)) {
      return cb(new Error(`Unsupported file type (${ext}). Allowed: ${Array.from(allowedExtensions).join(', ')}`));
    }
    cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: {
      fileSize: MAX_FILE_SIZE_BYTES,
      files: 20,
    },
  });
}

module.exports = {
  UPLOADS_ROOT,
  REPO_ALLOWED_EXTENSIONS,
  DOC_ALLOWED_EXTENSIONS,
  TASK_ALLOWED_EXTENSIONS,
  RECEIPT_ALLOWED_EXTENSIONS,
  QUOTATION_ALLOWED_EXTENSIONS,
  sanitizeFolderPath,
  resolveSafeUploadPath,
  repoUpload: createUploader('repositories', REPO_ALLOWED_EXTENSIONS),
  docUpload: createUploader('documents', DOC_ALLOWED_EXTENSIONS),
  taskUpload: createUploader('tasks', TASK_ALLOWED_EXTENSIONS),
  receiptUpload: createUploader('receipts', RECEIPT_ALLOWED_EXTENSIONS),
  quotationUpload: createUploader('quotations', QUOTATION_ALLOWED_EXTENSIONS),
  selfieUpload: createUploader('attendance', SELFIE_ALLOWED_EXTENSIONS),
};
