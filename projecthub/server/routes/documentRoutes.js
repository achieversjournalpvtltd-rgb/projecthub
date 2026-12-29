const express = require('express');
const {
  getDocuments,
  uploadDocument,
  downloadDocument,
  deleteDocument,
} = require('../controllers/documentController');
const { protect, authorize } = require('../middleware/auth');
const { docUpload } = require('../middleware/upload');

const router = express.Router();

router.use(protect);

router.get('/file/:docId/download', downloadDocument);
router.delete('/file/:docId', authorize('Admin', 'Developer'), deleteDocument);
router.get('/:projectId', getDocuments);
router.post(
  '/:projectId/upload',
  authorize('Admin', 'Developer'),
  docUpload.single('file'),
  uploadDocument
);

module.exports = router;
