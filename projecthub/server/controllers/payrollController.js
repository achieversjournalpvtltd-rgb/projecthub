const { Payroll } = require('../models/Payroll');
const { Attendance } = require('../models/Attendance');
const { User } = require('../models/User');
const { Company } = require('../models/Company');
const { hasPermission } = require('../middleware/auth');

function computeNetPay({ baseSalary, divisor, lopDays, overtimeHours, overtimeRate, bonuses, otherDeductions }) {
  const safeDiv = Math.max(1, Number(divisor) || 30);
  const daily = (Number(baseSalary) || 0) / safeDiv;
  const lopDeduction = Math.round(daily * (Number(lopDays) || 0) * 100) / 100;
  const overtimePay = Math.round((Number(overtimeHours) || 0) * (Number(overtimeRate) || 0) * 100) / 100;
  const netPay = Math.max(
    0,
    Math.round(((Number(baseSalary) || 0) - lopDeduction + overtimePay + (Number(bonuses) || 0) - (Number(otherDeductions) || 0)) * 100) / 100
  );
  return { lopDeduction, overtimePay, netPay };
}

function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

async function getPayroll(req, res, next) {
  try {
    const month = req.query.month || currentMonthStr();
    const canManage = req.user.role === 'Super Admin' || req.user.role === 'Admin' || hasPermission(req.user, 'payroll');

    const filter = { month };
    if (req.user.role === 'Super Admin') {
      if (req.activeCompanyId) filter.companyId = req.activeCompanyId;
    } else if (req.user.companyId) {
      filter.companyId = req.user.companyId;
    }
    if (!canManage) filter.userId = req.user._id;

    const records = await Payroll.find(filter)
      .populate('userId', 'name email role department jobTitle monthlySalary')
      .populate('preparedBy', 'name')
      .sort({ createdAt: -1 });

    const totals = {
      count: records.length,
      totalGross: records.reduce((s, r) => s + (r.baseSalary || 0) + (r.overtimePay || 0) + (r.bonuses || 0), 0),
      totalDeductions: records.reduce((s, r) => s + (r.lopDeduction || 0) + (r.otherDeductions || 0), 0),
      totalNetPay: records.reduce((s, r) => s + (r.netPay || 0), 0),
      paidCount: records.filter((r) => r.status === 'Paid').length,
    };

    return res.json({ records, totals, month, canManage });
  } catch (err) {
    next(err);
  }
}

async function generatePayroll(req, res, next) {
  try {
    const month = req.body.month || currentMonthStr();
    const companyId = req.activeCompanyId || req.user.companyId || null;

    let divisor = 30;
    let overtimeRate = 0;
    if (companyId) {
      const company = await Company.findById(companyId).select('policies');
      if (company?.policies) {
        divisor = company.policies.payrollDivisor || 30;
        overtimeRate = company.policies.overtimeHourlyRate || 0;
      }
    }

    const userFilter = { isActive: true, role: { $ne: 'Super Admin' } };
    if (companyId) userFilter.companyId = companyId;
    const users = await User.find(userFilter);

    const createdOrUpdated = [];
    for (const u of users) {
      const existing = await Payroll.findOne({ userId: u._id, month });
      if (existing) {
        createdOrUpdated.push(existing);
        continue;
      }
      const presentCount = await Attendance.countDocuments({
        userId: u._id,
        date: new RegExp(`^${month}`),
        status: { $in: ['Present', 'Late', 'Half Day'] },
      });

      const baseSalary = Number(u.monthlySalary) || 0;
      const calc = computeNetPay({
        baseSalary,
        divisor,
        lopDays: 0,
        overtimeHours: 0,
        overtimeRate,
        bonuses: 0,
        otherDeductions: 0,
      });

      const doc = await Payroll.create({
        companyId: u.companyId || companyId,
        userId: u._id,
        month,
        baseSalary,
        divisor,
        daysPresent: presentCount,
        lopDays: 0,
        lopDeduction: calc.lopDeduction,
        overtimeHours: 0,
        overtimePay: calc.overtimePay,
        bonuses: 0,
        otherDeductions: 0,
        netPay: calc.netPay,
        status: 'Draft',
        preparedBy: req.user._id,
      });
      createdOrUpdated.push(doc);
    }

    return res.status(201).json({
      message: `Payroll generated for ${month} (${createdOrUpdated.length} employee records).`,
      count: createdOrUpdated.length,
    });
  } catch (err) {
    next(err);
  }
}

async function updatePayroll(req, res, next) {
  try {
    const record = await Payroll.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Payroll record not found.' });

    const { baseSalary, divisor, lopDays, overtimeHours, overtimeRate, bonuses, otherDeductions, status, notes } =
      req.body;

    if (baseSalary !== undefined) record.baseSalary = Math.max(0, Number(baseSalary) || 0);
    if (divisor !== undefined) record.divisor = Math.max(1, Math.min(31, Number(divisor) || 30));
    if (lopDays !== undefined) record.lopDays = Math.max(0, Number(lopDays) || 0);
    if (overtimeHours !== undefined) record.overtimeHours = Math.max(0, Number(overtimeHours) || 0);
    if (bonuses !== undefined) record.bonuses = Math.max(0, Number(bonuses) || 0);
    if (otherDeductions !== undefined) record.otherDeductions = Math.max(0, Number(otherDeductions) || 0);
    if (notes !== undefined) record.notes = String(notes).trim();

    let companyOtRate = 0;
    if (record.companyId) {
      const company = await Company.findById(record.companyId).select('policies');
      companyOtRate = company?.policies?.overtimeHourlyRate || 0;
    }

    const calc = computeNetPay({
      baseSalary: record.baseSalary,
      divisor: record.divisor,
      lopDays: record.lopDays,
      overtimeHours: record.overtimeHours,
      overtimeRate: overtimeRate !== undefined ? Number(overtimeRate) : companyOtRate,
      bonuses: record.bonuses,
      otherDeductions: record.otherDeductions,
    });

    record.lopDeduction = calc.lopDeduction;
    record.overtimePay = calc.overtimePay;
    record.netPay = calc.netPay;

    if (status && ['Draft', 'Approved', 'Paid'].includes(status)) {
      record.status = status;
      if (status === 'Paid' && !record.paidAt) record.paidAt = new Date();
    }

    await record.save();
    const populated = await Payroll.findById(record._id).populate('userId', 'name email role department jobTitle');
    return res.json({ record: populated });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getPayroll,
  generatePayroll,
  updatePayroll,
};
