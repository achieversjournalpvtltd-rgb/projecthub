const express = require('express');
const {
  getProjects,
  createProject,
  getProjectById,
  updateProject,
  updateStage,
  addProjectNote,
  deleteProject,
} = require('../controllers/projectController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.route('/').get(getProjects).post(authorize('Admin'), createProject);

router
  .route('/:id')
  .get(getProjectById)
  .put(authorize('Admin'), updateProject)
  .delete(authorize('Admin'), deleteProject);

router.put('/:id/stages/:stageId', authorize('Admin', 'Developer'), updateStage);
router.post('/:id/notes', authorize('Admin', 'Developer'), addProjectNote);

module.exports = router;
