const express = require('express');
const router = express.Router();
const { protect, authorizePermission } = require('../middleware/auth');
const { getPayroll, generatePayroll, updatePayroll } = require('../controllers/payrollController');

router.use(protect);

router.get('/', getPayroll);
router.post('/generate', authorizePermission('payroll'), generatePayroll);
router.put('/:id', authorizePermission('payroll'), updatePayroll);

module.exports = router;
