const express = require('express');
const router = express.Router();
const { protect, authorize, authorizePermission } = require('../middleware/auth');
const { selfieUpload } = require('../middleware/upload');
const {
  getAttendance,
  getCompanyAttendanceOverview,
  checkIn,
  getSelfie,
  checkOut,
  requestCorrection,
  reviewCorrection,
  exportAttendanceCsv,
} = require('../controllers/attendanceController');

router.use(protect);

router.get('/', getAttendance);
router.get('/company-overview', authorize('Super Admin'), getCompanyAttendanceOverview);
router.get('/export', authorizePermission('attendance'), exportAttendanceCsv);
router.get('/:id/selfie', getSelfie);
router.post('/check-in', selfieUpload.single('selfie'), checkIn);
router.post('/check-out', selfieUpload.single('selfie'), checkOut);
router.post('/correction', requestCorrection);
router.put('/:id/correction', authorizePermission('attendance'), reviewCorrection);

module.exports = router;
