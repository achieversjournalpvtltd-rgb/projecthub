const fs = require('fs');
const path = require('path');
const { Attendance } = require('../models/Attendance');
const { Company } = require('../models/Company');
const { resolveSafeUploadPath } = require('../middleware/upload');
const { hasPermission } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTime12(hhmm = '09:00') {
  const [hStr, mStr] = String(hhmm).split(':');
  let h = Number(hStr);
  const m = Number(mStr) || 0;
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${suffix}`;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getCompanyScope(req) {
  if (req.user.role === 'Super Admin') {
    return req.activeCompanyId ? { companyId: req.activeCompanyId } : {};
  }
  return req.user.companyId ? { companyId: req.user.companyId } : {};
}

async function getAttendance(req, res, next) {
  try {
    const { month, date, userId, lateOnly } = req.query;
    const canManage =
      req.user.role === 'Super Admin' ||
      req.user.role === 'Admin' ||
      hasPermission(req.user, 'attendance');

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
    if (lateOnly === 'true') {
      filter.isLate = true;
    }

    const records = await Attendance.find(filter)
      .populate('userId', 'name email role department jobTitle')
      .populate('companyId', 'name industryType')
      .populate('correctionRequest.reviewedBy', 'name email')
      .sort({ date: -1, createdAt: -1 })
      .limit(400);

    const today = todayStr();
    const myToday = await Attendance.findOne({ userId: req.user._id, date: today });

    const stats = {
      total: records.length,
      onTime: records.filter((r) => !r.isLate && r.status === 'Present').length,
      late: records.filter((r) => r.isLate).length,
      flaggedLocation: records.filter((r) => r.locationVerificationStatus === 'Flagged').length,
    };

    return res.json({
      records,
      myToday: myToday || null,
      today,
      canManage,
      stats,
    });
  } catch (err) {
    next(err);
  }
}

async function getCompanyAttendanceOverview(req, res, next) {
  try {
    const month = req.query.month || todayStr().slice(0, 7);
    const companies = await Company.find({}).select('name industryType status policies').sort({ name: 1 });
    const allRecords = await Attendance.find({ date: new RegExp(`^${month}`) })
      .populate('userId', 'name email department')
      .populate('companyId', 'name')
      .sort({ date: -1 });

    const overview = companies.map((c) => {
      const list = allRecords.filter((r) => r.companyId?._id?.toString() === c._id.toString());
      return {
        companyId: c._id,
        companyName: c.name,
        industryType: c.industryType,
        totalCheckIns: list.length,
        onTimeCount: list.filter((r) => !r.isLate).length,
        lateCount: list.filter((r) => r.isLate).length,
        totalLateMinutes: list.reduce((s, r) => s + (r.lateMinutes || 0), 0),
        flaggedCount: list.filter((r) => r.locationVerificationStatus === 'Flagged').length,
      };
    });

    return res.json({ month, overview, totalRecords: allRecords.length });
  } catch (err) {
    next(err);
  }
}

async function checkIn(req, res, next) {
  try {
    const date = todayStr();
    const existing = await Attendance.findOne({ userId: req.user._id, date });
    if (existing && existing.checkIn) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'You have already checked in today. Duplicate check-in blocked.' });
    }

    // 1. MANDATORY LIVE SELFIE CHECK
    if (!req.file) {
      return res.status(400).json({
        message: 'Live selfie is mandatory for check-in. Please allow camera permission and capture a photo.',
      });
    }

    // 2. MANDATORY GPS LOCATION CHECK
    const lat = Number(req.body.latitude);
    const lng = Number(req.body.longitude);
    const accuracy = req.body.accuracy !== undefined ? Number(req.body.accuracy) : null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({
        message: 'GPS location is mandatory for check-in. Please allow location permission and try again.',
      });
    }

    const now = new Date(); // Server-side timestamp
    const companyId = req.activeCompanyId || req.user.companyId || null;

    let status = 'Present';
    let isLate = false;
    let lateMinutes = 0;
    let lateWarningMessage = '';
    let locationVerificationStatus = 'Not Configured';
    let locationDistanceMeters = null;

    if (companyId) {
      const company = await Company.findById(companyId).select('policies name');
      const pol = company?.policies || {};

      // Location verification against approved workplace coordinates
      if (pol.workplaceLat !== null && pol.workplaceLat !== undefined && pol.workplaceLng !== null && pol.workplaceLng !== undefined) {
        const radius = Number(pol.permittedRadiusMeters) || 200;
        const dist = haversineMeters(lat, lng, Number(pol.workplaceLat), Number(pol.workplaceLng));
        locationDistanceMeters = dist;
        if (dist <= radius) {
          locationVerificationStatus = 'Verified';
        } else if (pol.outsideRadiusAction === 'reject') {
          if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
          return res.status(403).json({
            message: `Check-in rejected: you are ${dist}m away from the approved workplace (permitted radius: ${radius}m).`,
            distanceMeters: dist,
            permittedRadiusMeters: radius,
          });
        } else {
          locationVerificationStatus = 'Flagged';
        }
      }

      // Automatic late check-in calculation
      const shiftStart = pol.shiftStart || '09:00';
      const grace = Number(pol.graceMinutes ?? 10);
      const [hh, mm] = shiftStart.split(':').map(Number);
      const officialTime = new Date(now);
      officialTime.setHours(hh || 9, mm || 0, 0, 0);
      const graceDeadline = new Date(officialTime.getTime() + grace * 60000);

      if (now > graceDeadline) {
        isLate = true;
        status = 'Late';
        lateMinutes = Math.max(1, Math.round((now.getTime() - officialTime.getTime()) / 60000));
        lateWarningMessage = `Warning: Your check-in is late by ${lateMinutes} minute${lateMinutes === 1 ? '' : 's'}. Your official reporting time is ${formatTime12(shiftStart)}.`;
      }
    }

    const relativePath = path.relative(path.resolve(__dirname, '../uploads'), req.file.path).replace(/\\/g, '/');

    let record;
    if (!existing) {
      record = await Attendance.create({
        companyId,
        userId: req.user._id,
        employeeName: req.user.name,
        date,
        checkIn: now,
        selfieStoragePath: relativePath,
        selfieUrl: '',
        gpsLatitude: lat,
        gpsLongitude: lng,
        gpsAccuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
        gpsTimestamp: now,
        locationDistanceMeters,
        locationVerificationStatus,
        isLate,
        lateMinutes,
        lateWarningMessage,
        status,
        notes: req.body?.notes || '',
      });
    } else {
      record = existing;
      record.checkIn = now;
      record.employeeName = req.user.name;
      record.selfieStoragePath = relativePath;
      record.gpsLatitude = lat;
      record.gpsLongitude = lng;
      record.gpsAccuracy = Number.isFinite(accuracy) ? Math.round(accuracy) : null;
      record.gpsTimestamp = now;
      record.locationDistanceMeters = locationDistanceMeters;
      record.locationVerificationStatus = locationVerificationStatus;
      record.isLate = isLate;
      record.lateMinutes = lateMinutes;
      record.lateWarningMessage = lateWarningMessage;
      record.status = status;
    }

    record.selfieUrl = `/attendance/${record._id}/selfie`;
    await record.save();

    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `Checked in with selfie & GPS (${status}${isLate ? `, late by ${lateMinutes}m` : ''}, location: ${locationVerificationStatus})`,
    });

    return res.status(201).json({
      record,
      warning: lateWarningMessage || null,
      locationWarning:
        locationVerificationStatus === 'Flagged'
          ? `Notice: Check-in was recorded ${locationDistanceMeters}m from the workplace and flagged for Admin review.`
          : null,
    });
  } catch (err) {
    next(err);
  }
}

async function getSelfie(req, res, next) {
  try {
    const isCheckout = req.query.type === 'checkout';
    const record = await Attendance.findById(req.params.id);
    const storagePath = isCheckout ? record?.checkOutSelfieStoragePath : record?.selfieStoragePath;
    if (!record || !storagePath) {
      return res.status(404).json({ message: isCheckout ? 'Check-out selfie not found.' : 'Selfie not found.' });
    }

    const canManage =
      req.user.role === 'Super Admin' ||
      ((req.user.role === 'Admin' || hasPermission(req.user, 'attendance')) &&
        (!req.user.companyId || !record.companyId || req.user.companyId.toString() === record.companyId.toString()));

    if (!canManage && record.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: cannot access another employee selfie.' });
    }

    const filePath = resolveSafeUploadPath(storagePath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Selfie file missing on server.' });
    }
    return res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
}

async function checkOut(req, res, next) {
  try {
    const date = todayStr();
    const record = await Attendance.findOne({ userId: req.user._id, date });
    if (!record || !record.checkIn) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Please check in first before checking out.' });
    }
    if (record.checkOut) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'You have already checked out today.' });
    }

    if (!req.file) {
      return res.status(400).json({
        message: 'Live selfie is mandatory for check-out. Please allow camera permission and capture a photo.',
      });
    }

    const now = new Date();
    const relativePath = path.relative(path.resolve(__dirname, '../uploads'), req.file.path).replace(/\\/g, '/');
    record.checkOut = now;
    record.checkOutSelfieStoragePath = relativePath;
    record.checkOutSelfieUrl = `/attendance/${record._id}/selfie?type=checkout`;

    const lat = Number(req.body?.latitude);
    const lng = Number(req.body?.longitude);
    const acc = Number(req.body?.accuracy);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      record.checkOutGpsLatitude = lat;
      record.checkOutGpsLongitude = lng;
      record.checkOutGpsAccuracy = Number.isFinite(acc) ? Math.round(acc) : null;
    }

    const diffMins = Math.max(0, Math.round((now.getTime() - new Date(record.checkIn).getTime()) / 60000));
    record.workMinutes = diffMins;
    if (diffMins < 240 && !record.isLate) {
      record.status = 'Half Day';
    }
    await record.save();

    await logActivity({
      user: req.user,
      action: 'project_updated',
      description: `Checked out with live selfie (${Math.floor(diffMins / 60)}h ${diffMins % 60}m worked)`,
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
        employeeName: req.user.name,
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
      if (record.correctionRequest.requestedCheckIn) record.checkIn = record.correctionRequest.requestedCheckIn;
      if (record.correctionRequest.requestedCheckOut) record.checkOut = record.correctionRequest.requestedCheckOut;
      if (record.checkIn && record.checkOut) {
        record.workMinutes = Math.max(
          0,
          Math.round((new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime()) / 60000)
        );
      }
      record.status = 'Present';
      record.isLate = false;
      record.lateMinutes = 0;
    }

    await record.save();
    return res.json({ record });
  } catch (err) {
    next(err);
  }
}

async function exportAttendanceCsv(req, res, next) {
  try {
    const { month, date } = req.query;
    const filter = { ...getCompanyScope(req) };
    if (date) filter.date = date;
    else if (month) filter.date = new RegExp(`^${month}`);

    const records = await Attendance.find(filter)
      .populate('userId', 'name email department')
      .populate('companyId', 'name')
      .sort({ date: -1 });

    const header = 'Date,Company,Employee,Department,Check In,Check Out,Hours,Status,Late,Late Minutes,Latitude,Longitude,Accuracy(m),Location Status\n';
    const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = records
      .map((r) =>
        [
          r.date,
          r.companyId?.name || 'Global',
          r.userId?.name || r.employeeName || '',
          r.userId?.department || '',
          r.checkIn ? new Date(r.checkIn).toISOString() : '',
          r.checkOut ? new Date(r.checkOut).toISOString() : '',
          r.workMinutes ? `${Math.floor(r.workMinutes / 60)}h ${r.workMinutes % 60}m` : '0',
          r.status,
          r.isLate ? 'Yes' : 'No',
          r.lateMinutes || 0,
          r.gpsLatitude ?? '',
          r.gpsLongitude ?? '',
          r.gpsAccuracy ?? '',
          r.locationVerificationStatus || '',
        ]
          .map(escCsv)
          .join(',')
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${date || month || 'report'}.csv"`);
    return res.send(header + rows);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAttendance,
  getCompanyAttendanceOverview,
  checkIn,
  getSelfie,
  checkOut,
  requestCorrection,
  reviewCorrection,
  exportAttendanceCsv,
};
