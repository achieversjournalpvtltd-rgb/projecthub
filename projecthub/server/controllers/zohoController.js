const axios = require('axios');
const { Project, buildDefaultStages } = require('../models/Project');
const Repository = require('../models/Repository');
const { logActivity } = require('../utils/activityLogger');

function isZohoConfigured() {
  return Boolean(
    process.env.ZOHO_CLIENT_ID &&
      process.env.ZOHO_CLIENT_SECRET &&
      process.env.ZOHO_REFRESH_TOKEN &&
      process.env.ZOHO_ORGANIZATION_ID
  );
}

function mapZohoStatus(raw = '') {
  const s = String(raw).toLowerCase();
  if (['accepted', 'invoiced', 'approved'].includes(s)) return 'Approved';
  if (['sent', 'viewed'].includes(s)) return 'Sent';
  if (['declined', 'rejected', 'expired'].includes(s)) return 'Rejected';
  return 'Draft';
}

async function getZohoStatus(req, res) {
  return res.json({
    configured: isZohoConfigured(),
    organizationConfigured: Boolean(process.env.ZOHO_ORGANIZATION_ID),
    apiDomain: process.env.ZOHO_API_DOMAIN || 'https://www.zohoapis.in',
  });
}

async function getZohoAccessToken() {
  const accountsUrl = process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in';
  const params = new URLSearchParams({
    refresh_token: process.env.ZOHO_REFRESH_TOKEN,
    client_id: process.env.ZOHO_CLIENT_ID,
    client_secret: process.env.ZOHO_CLIENT_SECRET,
    grant_type: 'refresh_token',
  });
  const res = await axios.post(`${accountsUrl}/oauth/v2/token`, params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 12000,
  });
  if (!res.data?.access_token) {
    throw new Error('Failed to refresh Zoho Books access token.');
  }
  return res.data.access_token;
}

/**
 * Sync live Quotations (Estimates) from Zoho Books REST API.
 */
async function syncZohoEstimates(req, res, next) {
  try {
    if (!isZohoConfigured()) {
      return res.status(400).json({
        message:
          'Zoho Books API credentials are not configured in server/.env. You can import Zoho Books CSV/Excel quotation exports directly without API keys.',
      });
    }

    const token = await getZohoAccessToken();
    const apiDomain = process.env.ZOHO_API_DOMAIN || 'https://www.zohoapis.in';
    const orgId = process.env.ZOHO_ORGANIZATION_ID;

    const zohoRes = await axios.get(`${apiDomain}/books/v3/estimates`, {
      params: { organization_id: orgId },
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      timeout: 15000,
    });

    const estimates = zohoRes.data?.estimates || [];
    let importedCount = 0;

    for (const est of estimates) {
      const refId = est.estimate_number || est.estimate_id;
      const amount = Number(est.total) || 0;
      const currency = est.currency_code || 'INR';
      const status = mapZohoStatus(est.status);
      const clientName = est.customer_name || '';
      const validUntil = est.expiry_date ? new Date(est.expiry_date) : null;
      const projectName = est.reference_number || est.project_name || `${clientName} - ${refId}`;

      let project = await Project.findOne({
        $or: [
          { 'quotation.zohoEstimateId': est.estimate_id },
          { 'quotation.referenceId': refId },
          { name: projectName },
        ],
      });

      if (project) {
        project.clientName = clientName || project.clientName;
        project.totalBudget = amount > 0 ? amount : project.totalBudget;
        project.quotation = {
          ...project.quotation,
          amount,
          currency,
          status,
          validUntil,
          referenceId: refId,
          zohoEstimateId: est.estimate_id,
          source: 'Zoho Books',
          notes: est.notes || project.quotation?.notes || '',
        };
        await project.save();
      } else {
        const startDate = est.date ? new Date(est.date) : new Date();
        const expectedEndDate = validUntil || new Date(Date.now() + 30 * 86400000);
        project = await Project.create({
          name: projectName,
          description: est.notes || `Imported from Zoho Books quotation ${refId}`,
          category: 'Zoho Books Project',
          clientName,
          totalBudget: amount,
          startDate,
          expectedEndDate,
          projectManager: req.user._id,
          teamMembers: [req.user._id],
          status: status === 'Approved' ? 'In Progress' : 'Planning',
          quotation: {
            amount,
            currency,
            status,
            validUntil,
            referenceId: refId,
            zohoEstimateId: est.estimate_id,
            source: 'Zoho Books',
            notes: est.notes || '',
          },
          stages: buildDefaultStages(startDate, expectedEndDate, req.user._id),
          createdBy: req.user._id,
        });
        await Repository.create({
          projectId: project._id,
          repositoryName: `${project.name} Repository`,
          storageLocation: `repositories/${project._id}`,
          uploadedBy: req.user._id,
        });
      }
      importedCount += 1;
    }

    await logActivity({
      user: req.user,
      action: 'zoho_sync',
      description: `Synced ${importedCount} quotation(s) from Zoho Books API`,
    });

    return res.json({
      message: `Synced ${importedCount} quotation(s) from Zoho Books.`,
      count: importedCount,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Import Zoho Books quotation CSV/Excel export rows directly (no API key required).
 */
async function importZohoQuotations(req, res, next) {
  try {
    const { rows = [] } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: 'No quotation rows provided.' });
    }

    let importedCount = 0;

    for (const raw of rows) {
      const refId = String(
        raw['Estimate Number'] ||
          raw['Quote Number'] ||
          raw['Reference Number'] ||
          raw.referenceId ||
          raw.estimate_number ||
          `QT-ZB-${Date.now().toString().slice(-5)}`
      ).trim();

      const clientName = String(
        raw['Customer Name'] || raw.Customer || raw.Client || raw.clientName || ''
      ).trim();

      const projectName = String(
        raw['Project Name'] ||
          raw.Project ||
          raw['Reference Number'] ||
          raw.name ||
          (clientName ? `${clientName} (${refId})` : refId)
      ).trim();

      const rawAmount =
        raw.Total ?? raw['Total Amount'] ?? raw.Amount ?? raw.amount ?? raw['Sub Total'] ?? 0;
      const amount = Number(String(rawAmount).replace(/[^0-9.-]/g, '')) || 0;

      const currency = String(
        raw['Currency Code'] || raw.Currency || raw.currency || 'INR'
      )
        .trim()
        .toUpperCase();

      const status = mapZohoStatus(raw.Status || raw['Estimate Status'] || raw.status || 'Draft');
      const expiryRaw = raw['Expiry Date'] || raw['Valid Until'] || raw.validUntil || null;
      const validUntil = expiryRaw ? new Date(expiryRaw) : null;
      const notes = String(raw.Notes || raw.Description || raw.notes || '').trim();

      if (!projectName) continue;

      let project = await Project.findOne({
        $or: [{ 'quotation.referenceId': refId }, { name: projectName }],
      });

      if (project) {
        project.clientName = clientName || project.clientName;
        if (amount > 0) {
          project.totalBudget = amount;
        }
        project.quotation = {
          ...project.quotation,
          amount: amount > 0 ? amount : project.quotation?.amount || 0,
          currency,
          status,
          validUntil: validUntil && !Number.isNaN(validUntil.getTime()) ? validUntil : project.quotation?.validUntil,
          referenceId: refId,
          source: 'Zoho Books',
          notes: notes || project.quotation?.notes || '',
        };
        await project.save();
      } else {
        const startDate = new Date();
        const expectedEndDate =
          validUntil && !Number.isNaN(validUntil.getTime())
            ? validUntil
            : new Date(Date.now() + 30 * 86400000);

        project = await Project.create({
          name: projectName,
          description: notes || `Zoho Books quotation ${refId}${clientName ? ` for ${clientName}` : ''}`,
          category: 'Zoho Books Quotation',
          clientName,
          totalBudget: amount,
          startDate,
          expectedEndDate,
          projectManager: req.user._id,
          teamMembers: [req.user._id],
          status: status === 'Approved' ? 'In Progress' : 'Planning',
          quotation: {
            amount,
            currency,
            status,
            validUntil: validUntil && !Number.isNaN(validUntil.getTime()) ? validUntil : null,
            referenceId: refId,
            source: 'Zoho Books',
            notes,
          },
          stages: buildDefaultStages(startDate, expectedEndDate, req.user._id),
          createdBy: req.user._id,
        });

        await Repository.create({
          projectId: project._id,
          repositoryName: `${project.name} Repository`,
          storageLocation: `repositories/${project._id}`,
          uploadedBy: req.user._id,
        });
      }

      importedCount += 1;
    }

    await logActivity({
      user: req.user,
      action: 'zoho_import',
      description: `Imported ${importedCount} Zoho Books quotation(s) via file upload`,
    });

    return res.status(201).json({
      message: `Successfully imported ${importedCount} Zoho Books quotation(s).`,
      count: importedCount,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getZohoStatus,
  syncZohoEstimates,
  importZohoQuotations,
};
