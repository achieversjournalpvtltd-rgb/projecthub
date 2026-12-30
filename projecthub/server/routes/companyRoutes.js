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
} = require('../controllers/companyController');

router.use(protect);

router.get('/templates', getIndustryTemplates);
router.get('/current', getCurrentCompany);
router.put('/current', authorize('Admin', 'Super Admin'), updateCompany);

router.get('/', authorize('Super Admin'), getCompanies);
router.post('/', authorize('Super Admin'), createCompany);
router.put('/:id', authorize('Super Admin', 'Admin'), updateCompany);
router.delete('/:id', authorize('Super Admin'), deleteCompany);

module.exports = router;
