const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getIndustryTemplates,
  getCompanies,
  getCurrentCompany,
  createCompany,
  updateCompany,
  deleteCompany,
  getWorkflow,
  updateWorkflow,
  getGroupedProjects,
  getAttendanceSettings,
  updateAttendanceSettings,
} = require('../controllers/companyController');

router.use(protect);

router.get('/templates', getIndustryTemplates);
router.get('/current', getCurrentCompany);
router.put('/current', authorize('Admin', 'Super Admin'), updateCompany);

// Company-specific Workflow Builder
router.get('/workflow', getWorkflow);
router.put('/workflow', authorize('Admin', 'Super Admin'), updateWorkflow);
router.get('/:id/workflow', getWorkflow);
router.put('/:id/workflow', authorize('Admin', 'Super Admin'), updateWorkflow);

// Company-specific Attendance Settings
router.get('/attendance-settings', getAttendanceSettings);
router.put('/attendance-settings', authorize('Admin', 'Super Admin'), updateAttendanceSettings);
router.get('/:id/attendance-settings', getAttendanceSettings);
router.put('/:id/attendance-settings', authorize('Admin', 'Super Admin'), updateAttendanceSettings);

// Super Admin company-wise grouped projects
router.get('/grouped-projects', authorize('Super Admin'), getGroupedProjects);

router.get('/', authorize('Super Admin'), getCompanies);
router.post('/', authorize('Super Admin'), createCompany);
router.put('/:id', authorize('Super Admin', 'Admin'), updateCompany);
router.delete('/:id', authorize('Super Admin'), deleteCompany);

module.exports = router;
