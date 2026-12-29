const express = require('express');
const {
  getTasks,
  createTask,
  updateTask,
  addComment,
  uploadTaskAttachment,
  downloadTaskAttachment,
  deleteTask,
} = require('../controllers/taskController');
const { protect, authorize } = require('../middleware/auth');
const { taskUpload } = require('../middleware/upload');

const router = express.Router();

router.use(protect);

router.route('/').get(getTasks).post(authorize('Admin'), createTask);

router
  .route('/:id')
  .put(authorize('Admin', 'Developer'), updateTask)
  .delete(authorize('Admin'), deleteTask);

router.post('/:id/comments', authorize('Admin', 'Developer'), addComment);
router.post(
  '/:id/attachments',
  authorize('Admin', 'Developer'),
  taskUpload.single('file'),
  uploadTaskAttachment
);
router.get('/:id/attachments/:attachmentId/download', downloadTaskAttachment);

module.exports = router;
