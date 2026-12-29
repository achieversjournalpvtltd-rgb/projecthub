const express = require('express');
const multer = require('multer');
const {
  getExpenses,
  extractVoiceExpense,
  createExpense,
  updateExpense,
  updateExpenseStatus,
  getExpenseReceipt,
  importExpenses,
  deleteExpense,
} = require('../controllers/expenseController');
const { protect, authorize } = require('../middleware/auth');
const { receiptUpload } = require('../middleware/upload');

const router = express.Router();

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

router.use(protect);

router.get('/', getExpenses);
router.post('/', authorize('Admin', 'Developer'), receiptUpload.single('receipt'), createExpense);
router.post('/voice-extract', authorize('Admin', 'Developer'), audioUpload.single('audio'), extractVoiceExpense);
router.post('/import', authorize('Admin'), importExpenses);
router.put('/:id', authorize('Admin', 'Developer'), receiptUpload.single('receipt'), updateExpense);
router.put('/:id/status', authorize('Admin'), updateExpenseStatus);
router.get('/:id/receipt', getExpenseReceipt);
router.delete('/:id', authorize('Admin', 'Developer'), deleteExpense);

module.exports = router;
