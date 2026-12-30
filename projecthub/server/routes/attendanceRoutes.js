const express = require('express');
const router = express.Router();
const { protect, authorizePermission } = require('../middleware/auth');
const {
  getAttendance,
  checkIn,
  checkOut,
  requestCorrection,
  reviewCorrection,
} = require('../controllers/attendanceController');

router.use(protect);

router.get('/', getAttendance);
router.post('/check-in', checkIn);
router.post('/check-out', checkOut);
router.post('/correction', requestCorrection);
router.put('/:id/correction', authorizePermission('attendance'), reviewCorrection);

module.exports = router;
