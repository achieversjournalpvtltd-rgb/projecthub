const express = require('express');
const {
  getDashboardReport,
  getProjectsReport,
  getTasksReport,
  getTeamReport,
} = require('../controllers/reportController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/dashboard', getDashboardReport);
router.get('/projects', getProjectsReport);
router.get('/tasks', getTasksReport);
router.get('/team', getTeamReport);

module.exports = router;
