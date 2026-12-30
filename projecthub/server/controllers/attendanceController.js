const { Attendance } = require('../models/Attendance');
const { Company } = require('../models/Company');
const { hasPermission } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCompanyScope(req) {
  if (req.user.role === 'Super Admin') {
    return req.activeCompanyId ? { companyId: req.activeCompanyId } : {};
  }
  return req.user.companyId ? { companyId: req.user.companyId } : {};
}

async function getAttendance(req, res, next) {
  try {
    const { month, date, userId } = req.query;
    const canManage = req.user.role === 'Super Admin' || req.user.role === 'Admin' || hasPermission(req.user, 'attendance');

    const filter = { ...getCompanyScope(req) };
    if (!canManage) {
      filter.userId = req.user._id;
    } else if (userId) {
      filter.userId = userId;
    }

    if (date) {
      filter.date = date;
    } else if (month) {
      filter.date = new RegExp(`^${month}`);
    }

    const records = await Attendance.find(filter)
      .populate('userId', 'name email role department jobTitle')
      .populate('correctionRequest.reviewedBy', 'name email')
      .sort({ date: -1, createdAt: -1 })
      .limit(300);

    const today = todayStr();
    const myToday = await Attendance.findOne({ userId: req.user._id, date: today });

    return res.json({
      records,
      myToday: myToday || null,
      today,
      canManage,
    });
  } catch (err) {
    next(err);
  }
}

async function checkIn(req, res, next) {
  try {
    const date = todayStr();
    let record = await Attendance.findOne({ userId: req.user._id, date });
    if (record && record.checkIn) {
      return res.status(400).json({ message: 'You have already checked in today.' });
    }

    const now = new Date();
    let status = 'Present';
    const companyId = req.activeCompanyId || req.user.companyId || null;
    if (companyId) {
      const company = await Company.findById(companyId).select('policies');
      if (company?.policies?.shiftStart) {
        const [hh, mm] = company.policies.shiftStart.split(':').map(Number);
        const shiftTime = new Date(now);
        shiftTime.setHours(hh || 9, (mm || 30) + (company.policies.graceMinutes || 15), 0, 0);
        if (now > shiftTime) status = 'Late';
      }
    }

    if (!record) {
      record = await Attendance.create({
        companyId,
        userId: req.user._id,
        date,
        checkIn: now,
        status,
        notes: req.body?.notes || '',
      });
    } else {
      record.checkIn = now;
      record.status = status;
      await record.save();
    }

    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `Checked in for attendance (${status})`,
    });

    return res.status(201).json({ record });
  } catch (err) {
    next(err);
  }
}

async function checkOut(req, res, next) {
  try {
    const date = todayStr();
    const record = await Attendance.findOne({ userId: req.user._id, date });
    if (!record || !record.checkIn) {
      return res.status(400).json({ message: 'Please check in first before checking out.' });
    }
    if (record.checkOut) {
      return res.status(400).json({ message: 'You have already checked out today.' });
    }

    const now = new Date();
    record.checkOut = now;
    const diffMins = Math.max(0, Math.round((now.getTime() - new Date(record.checkIn).getTime()) / 60000));
    record.workMinutes = diffMins;
    if (diffMins < 240) {
      record.status = 'Half Day';
    }
    await record.save();

    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `Checked out (${Math.floor(diffMins / 60)}h ${diffMins % 60}m worked)`,
    });

    return res.json({ record });
  } catch (err) {
    next(err);
  }
}

async function requestCorrection(req, res, next) {
  try {
    const { date, requestedCheckIn, requestedCheckOut, reason } = req.body;
    if (!date || !reason || !reason.trim()) {
      return res.status(400).json({ message: 'Date and reason are required for a correction request.' });
    }

    let record = await Attendance.findOne({ userId: req.user._id, date });
    if (!record) {
      record = new Attendance({
        companyId: req.activeCompanyId || req.user.companyId || null,
        userId: req.user._id,
        date,
        status: 'Absent',
      });
    }

    record.correctionRequest = {
      requested: true,
      requestedCheckIn: requestedCheckIn ? new Date(requestedCheckIn) : record.checkIn,
      requestedCheckOut: requestedCheckOut ? new Date(requestedCheckOut) : record.checkOut,
      reason: reason.trim(),
      status: 'Pending',
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: '',
    };

    await record.save();
    return res.status(201).json({ record, message: 'Correction request submitted for approval.' });
  } catch (err) {
    next(err);
  }
}

async function reviewCorrection(req, res, next) {
  try {
    const { action, reviewNote = '' } = req.body;
    if (!['Approved', 'Rejected'].includes(action)) {
      return res.status(400).json({ message: 'Action must be Approved or Rejected.' });
    }

    const record = await Attendance.findById(req.params.id);
    if (!record || !record.correctionRequest?.requested) {
      return res.status(404).json({ message: 'Attendance correction request not found.' });
    }

    record.correctionRequest.status = action;
    record.correctionRequest.reviewedBy = req.user._id;
    record.correctionRequest.reviewedAt = new Date();
    record.correctionRequest.reviewNote = reviewNote.trim();

    if (action === 'Approved') {
      if (record.correctionRequest.requestedCheckIn) {
        record.checkIn = record.correctionRequest.requestedCheckIn;
      }
      if (record.correctionRequest.requestedCheckOut) {
        record.checkOut = record.correctionRequest.requestedCheckOut;
      }
      if (record.checkIn && record.checkOut) {
        record.workMinutes = Math.max(
          0,
          Math.round((new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime()) / 60000)
        );
      }
      record.status = 'Present';
    }

    await record.save();
    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `${action} attendance correction for ${record.date}`,
    });

    return res.json({ record });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAttendance,
  checkIn,
  checkOut,
  requestCorrection,
  reviewCorrection,
};
