const express = require('express');
const {
  getInvoices,
  createInvoice,
  reviewInvoice,
  deleteInvoice,
} = require('../controllers/invoiceController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.route('/').get(getInvoices).post(authorize('Admin', 'Developer'), createInvoice);
router.put('/:id/status', authorize('Admin', 'Developer'), reviewInvoice);
router.delete('/:id', authorize('Admin', 'Developer'), deleteInvoice);

module.exports = router;
