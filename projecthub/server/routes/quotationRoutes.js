const express = require('express');
const multer = require('multer');
const {
  getQuotations,
  extractQuotationFromPdf,
  getTempQuotationPdf,
  createQuotation,
  updateQuotation,
  getQuotationFile,
  reviewQuotation,
  deleteQuotation,
} = require('../controllers/quotationController');
const { protect, authorize } = require('../middleware/auth');
const { quotationUpload } = require('../middleware/upload');

const router = express.Router();

const pdfMemoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      return cb(null, true);
    }
    return cb(new Error('Only PDF files (.pdf) are allowed.'));
  },
});

router.use(protect);

router.post('/extract-pdf', authorize('Admin', 'Developer'), pdfMemoryUpload.single('file'), extractQuotationFromPdf);
router.get('/temp/:tempName', authorize('Admin', 'Developer'), getTempQuotationPdf);

router
  .route('/')
  .get(getQuotations)
  .post(authorize('Admin', 'Developer'), quotationUpload.single('file'), createQuotation);

router.get('/:id/file', getQuotationFile);
router.put('/:id', authorize('Admin'), updateQuotation);
router.put('/:id/status', authorize('Admin'), reviewQuotation);
router.delete('/:id', authorize('Admin'), deleteQuotation);

module.exports = router;
