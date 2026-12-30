const express = require('express');
const router = express.Router();
const { protect, authorize, authorizePermission } = require('../middleware/auth');
const {
  getCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getPendingApprovals,
  getRecycleBin,
  restoreProject,
  purgeProject,
} = require('../controllers/operationsController');

router.use(protect);

// Customers
router.get('/customers', getCustomers);
router.post('/customers', authorize('Admin', 'Super Admin'), createCustomer);
router.put('/customers/:id', authorize('Admin', 'Super Admin'), updateCustomer);
router.delete('/customers/:id', authorize('Admin', 'Super Admin'), deleteCustomer);

// Unified Approvals Queue
router.get('/approvals', authorizePermission('approvals'), getPendingApprovals);

// Recycle Bin
router.get('/recycle-bin', authorize('Admin', 'Super Admin'), getRecycleBin);
router.post('/recycle-bin/:id/restore', authorize('Admin', 'Super Admin'), restoreProject);
router.delete('/recycle-bin/:id/purge', authorize('Admin', 'Super Admin'), purgeProject);

module.exports = router;
