const { requireAdminAuth } = require('../middleware/adminAuth');
const { getDashboard, exportTransactionsCsv, getQuickSummary } = require('../controllers/admin');

function registerAdminRoutes(app) {
  app.get('/api/admin/dashboard', requireAdminAuth, getDashboard);
  app.get('/api/admin/export/csv', requireAdminAuth, exportTransactionsCsv);
  app.get('/api/admin/quick-summary', requireAdminAuth, getQuickSummary);
}

module.exports = { registerAdminRoutes };
