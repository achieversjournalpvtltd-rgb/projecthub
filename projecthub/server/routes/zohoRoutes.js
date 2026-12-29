const express = require('express');
const {
  getZohoStatus,
  syncZohoEstimates,
  importZohoQuotations,
} = require('../controllers/zohoController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/status', getZohoStatus);
router.post('/sync', authorize('Admin'), syncZohoEstimates);
router.post('/import', authorize('Admin'), importZohoQuotations);

module.exports = router;
