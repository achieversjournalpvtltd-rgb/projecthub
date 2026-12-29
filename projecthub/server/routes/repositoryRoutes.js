const express = require('express');
const {
  getRepository,
  uploadFiles,
  listFiles,
  getFileContent,
  downloadFile,
  deleteFile,
  connectGithub,
} = require('../controllers/repositoryController');
const { protect, authorize } = require('../middleware/auth');
const { repoUpload } = require('../middleware/upload');

const router = express.Router();

router.use(protect);

router.get('/files/:fileId/content', getFileContent);
router.get('/files/:fileId/download', downloadFile);
router.delete('/files/:fileId', authorize('Admin', 'Developer'), deleteFile);

router.get('/:projectId', getRepository);
router.get('/:projectId/files', listFiles);
router.post(
  '/:projectId/upload',
  authorize('Admin', 'Developer'),
  repoUpload.array('files', 20),
  uploadFiles
);
router.put('/:projectId/github', authorize('Admin', 'Developer'), connectGithub);

module.exports = router;
