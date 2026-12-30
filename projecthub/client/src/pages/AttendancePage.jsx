import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  Clock,
  Camera,
  MapPin,
  LogOut,
  AlertTriangle,
  Check,
  X,
  Download,
  Eye,
  Settings,
  Building2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import SortableHeader from '../components/SortableHeader';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime } from '../utils/formatters';

function formatMinutes(m) {
  if (!m) return '—';
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export default function AttendancePage() {
  const { user, activeCompanyId } = useAuth();
  const isSuperAdmin = user?.role === 'Super Admin';
  const isAdminOrSuper = user?.role === 'Admin' || isSuperAdmin;

  const [records, setRecords] = useState([]);
  const [companyOverview, setCompanyOverview] = useState([]);
  const [stats, setStats] = useState({});
  const [myToday, setMyToday] = useState(null);
  const [today, setToday] = useState('');
  const [canManage, setCanManage] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [lateOnly, setLateOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [lateWarning, setLateWarning] = useState('');
  const [error, setError] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'date', dir: 'desc' });

  // Strict Selfie + GPS Modal (Check-In & Check-Out)
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [modalMode, setModalMode] = useState('checkin'); // 'checkin' | 'checkout'
  const [cameraError, setCameraError] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [gpsData, setGpsData] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [selfieBlob, setSelfieBlob] = useState(null);
  const [selfiePreview, setSelfiePreview] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Evidence preview modal
  const [previewRecord, setPreviewRecord] = useState(null);

  // Correction modal
  const [corrOpen, setCorrOpen] = useState(false);
  const [corrForm, setCorrForm] = useState({ date: '', reason: '' });

  const loadAttendance = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/attendance', {
        params: { month, lateOnly: lateOnly ? 'true' : undefined },
      });
      setRecords(data.records || []);
      setMyToday(data.myToday || null);
      setToday(data.today || '');
      setCanManage(Boolean(data.canManage));
      setStats(data.stats || {});
      if (data.myToday?.lateWarningMessage) {
        setLateWarning(data.myToday.lateWarningMessage);
      }

      if (isSuperAdmin) {
        const ovRes = await api.get('/attendance/company-overview', { params: { month } });
        setCompanyOverview(ovRes.data.overview || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttendance();
    const onSwitch = () => loadAttendance();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, [month, lateOnly, activeCompanyId]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported by your browser. Please use a modern browser on HTTPS or localhost.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError(
        'Camera permission denied. Please allow camera access in your browser address bar settings to capture a live selfie. Gallery uploads are not allowed.'
      );
    }
  };

  const captureGps = () => {
    setGpsError('');
    setGpsLoading(true);
    if (!navigator.geolocation) {
      setGpsError('GPS geolocation is not supported on this device.');
      setGpsLoading(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsData({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === 1) {
          setGpsError(
            'GPS location permission denied. Please enable Location permission in your browser/device settings and click Retry GPS.'
          );
        } else {
          setGpsError('Unable to obtain GPS location. Ensure device location services are turned on and try again.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const openCheckInModal = (mode = 'checkin') => {
    setError('');
    setMessage('');
    setModalMode(mode);
    setSelfieBlob(null);
    setSelfiePreview('');
    setGpsData(null);
    setCameraError('');
    setGpsError('');
    setCheckInOpen(true);
    setTimeout(() => {
      startCamera();
      captureGps();
    }, 100);
  };

  const closeCheckInModal = () => {
    stopCamera();
    setCheckInOpen(false);
  };

  const takeSelfie = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          setSelfieBlob(blob);
          setSelfiePreview(URL.createObjectURL(blob));
          stopCamera();
        }
      },
      'image/jpeg',
      0.85
    );
  };

  const retakeSelfie = () => {
    setSelfieBlob(null);
    setSelfiePreview('');
    startCamera();
  };

  const submitStrictCheckIn = async () => {
    if (modalMode === 'checkin' && (!selfieBlob || !gpsData)) {
      setError('Both a live selfie and GPS location are compulsory to check in.');
      return;
    }
    if (modalMode === 'checkout' && !selfieBlob) {
      setError('A live selfie is mandatory to check out.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('selfie', selfieBlob, `${modalMode}-selfie-${Date.now()}.jpg`);
      if (gpsData) {
        fd.append('latitude', String(gpsData.latitude));
        fd.append('longitude', String(gpsData.longitude));
        fd.append('accuracy', String(gpsData.accuracy));
      }

      const endpoint = modalMode === 'checkout' ? '/attendance/check-out' : '/attendance/check-in';
      const { data } = await api.post(endpoint, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      closeCheckInModal();
      if (modalMode === 'checkout') {
        setMessage('Check-out verified and recorded with live selfie.');
      } else {
        setMessage(
          data.locationWarning
            ? `Checked in! ${data.locationWarning}`
            : 'Check-in verified and recorded with selfie & GPS.'
        );
        if (data.warning) setLateWarning(data.warning);
      }
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || `${modalMode === 'checkout' ? 'Check-out' : 'Check-in'} failed.`);
    } finally {
      setSubmitting(false);
    }
  };

  const submitCorrection = async (e) => {
    e.preventDefault();
    try {
      await api.post('/attendance/correction', corrForm);
      setCorrOpen(false);
      setMessage('Correction request submitted for Admin review.');
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit correction.');
    }
  };

  const reviewCorrection = async (id, action) => {
    try {
      await api.put(`/attendance/${id}/correction`, { action });
      setMessage(`Correction ${action.toLowerCase()}.`);
      await loadAttendance();
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed.');
    }
  };

  const handleExport = () => {
    const url = buildAuthorizedDownloadUrl(`/attendance/export?month=${encodeURIComponent(month)}`);
    window.open(url, '_blank');
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));
  };

  const sortedRecords = useMemo(() => {
    return [...records].sort((a, b) => {
      const av = sortConfig.key === 'userName' ? a.userId?.name || a.employeeName || '' : a[sortConfig.key] || '';
      const bv = sortConfig.key === 'userName' ? b.userId?.name || b.employeeName || '' : b[sortConfig.key] || '';
      return sortConfig.dir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [records, sortConfig]);

  useEffect(() => () => stopCamera(), []);

  if (loading) return <LoadingSpinner text="Loading attendance..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Strict Attendance & Verification</h1>
          <p className="text-sm text-slate-500">Live selfie and GPS location are compulsory for every check-in.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          {canManage && (
            <>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-slate-800 text-sm font-medium hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> Export CSV
              </button>
              {isAdminOrSuper && (
                <Link
                  to="/attendance/settings"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-slate-800 text-sm font-medium hover:bg-slate-50"
                >
                  <Settings className="w-4 h-4" /> Settings
                </Link>
              )}
            </>
          )}
        </div>
      </div>

      {lateWarning && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Late Attendance Warning</p>
            <p>{lateWarning}</p>
          </div>
        </div>
      )}
      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* Today's Strict Punch Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-indigo-500/20 text-[#163b76] dark:text-indigo-400 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Today ({today})</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
              {myToday?.checkIn ? `In: ${formatDateTime(myToday.checkIn)}` : 'Not checked in yet'}
              {myToday?.checkOut ? ` • Out: ${formatDateTime(myToday.checkOut)} (${formatMinutes(myToday.workMinutes)})` : ''}
            </p>
            {myToday?.locationVerificationStatus && myToday?.checkIn && (
              <p className="text-xs text-slate-500 mt-0.5">
                GPS: <strong>{myToday.locationVerificationStatus}</strong>
                {myToday.locationDistanceMeters !== null ? ` (${myToday.locationDistanceMeters}m from workplace)` : ''}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!myToday?.checkIn && (
            <button
              type="button"
              onClick={() => openCheckInModal('checkin')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium"
            >
              <Camera className="w-4 h-4" /> Check In (Selfie + GPS)
            </button>
          )}
          {myToday?.checkIn && !myToday?.checkOut && (
            <button
              type="button"
              onClick={() => openCheckInModal('checkout')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
            >
              <LogOut className="w-4 h-4" /> Check Out (Selfie)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setCorrForm({ date: today, reason: '' });
              setCorrOpen(true);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-50"
          >
            Correction
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Records', value: stats.total || 0 },
          { label: 'On Time', value: stats.onTime || 0, cls: 'text-emerald-600' },
          { label: 'Late Check-Ins', value: stats.late || 0, cls: 'text-amber-600' },
          { label: 'Flagged Locations', value: stats.flaggedLocation || 0, cls: 'text-rose-600' },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">{k.label}</p>
            <p className={`text-2xl font-bold mt-1 ${k.cls || 'text-slate-900 dark:text-white'}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Super Admin Company-Wise Overview */}
      {isSuperAdmin && companyOverview.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 font-semibold text-sm">
            <Building2 className="w-4 h-4 text-[#163b76]" /> Company-Wise Attendance Overview ({month})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Company</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Total Check-Ins</th>
                  <th className="px-4 py-2.5 text-left font-semibold">On Time</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Late</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Late Minutes</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Flagged GPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {companyOverview.map((c) => (
                  <tr key={c.companyId}>
                    <td className="px-4 py-2.5 font-semibold">{c.companyName}</td>
                    <td className="px-4 py-2.5">{c.totalCheckIns}</td>
                    <td className="px-4 py-2.5 text-emerald-600 font-medium">{c.onTimeCount}</td>
                    <td className="px-4 py-2.5 text-amber-600 font-medium">{c.lateCount}</td>
                    <td className="px-4 py-2.5">{c.totalLateMinutes}m</td>
                    <td className="px-4 py-2.5 text-rose-600 font-medium">{c.flaggedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Records Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-semibold text-sm">Attendance Records ({sortedRecords.length})</h2>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" checked={lateOnly} onChange={(e) => setLateOnly(e.target.checked)} />
            Show Late Only
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 uppercase">
              <tr>
                <SortableHeader label="Date" sortKey="date" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Employee" sortKey="userName" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-left font-semibold">Check In / Out</th>
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <th className="px-4 py-3 text-left font-semibold">GPS Verification</th>
                <th className="px-4 py-3 text-left font-semibold">Evidence</th>
                <th className="px-4 py-3 text-left font-semibold">Correction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No attendance records found for {month}.
                  </td>
                </tr>
              ) : (
                sortedRecords.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium">{r.date}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.userId?.name || r.employeeName || '—'}</div>
                      <div className="text-xs text-slate-500">{r.companyId?.name || ''}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>In: {r.checkIn ? formatDateTime(r.checkIn) : '—'}</div>
                      <div className="text-slate-500">Out: {r.checkOut ? formatDateTime(r.checkOut) : '—'} ({formatMinutes(r.workMinutes)})</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                          r.status === 'Present'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'Late'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {r.status}
                        {r.isLate ? ` (+${r.lateMinutes}m)` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${
                          r.locationVerificationStatus === 'Verified'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.locationVerificationStatus === 'Flagged'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {r.locationVerificationStatus || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {r.selfieUrl || r.gpsLatitude ? (
                        <button
                          type="button"
                          onClick={() => setPreviewRecord(r)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#163b76] hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.correctionRequest?.requested ? (
                        <div className="flex items-center gap-1.5">
                          <span>{r.correctionRequest.status}</span>
                          {canManage && r.correctionRequest.status === 'Pending' && (
                            <>
                              <button type="button" onClick={() => reviewCorrection(r._id, 'Approved')} className="p-1 rounded bg-emerald-50 text-emerald-700">
                                <Check className="w-3 h-3" />
                              </button>
                              <button type="button" onClick={() => reviewCorrection(r._id, 'Rejected')} className="p-1 rounded bg-rose-50 text-rose-700">
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Strict Live Selfie + GPS Check-In / Check-Out Modal */}
      <Modal
        isOpen={checkInOpen}
        onClose={closeCheckInModal}
        title={
          modalMode === 'checkout'
            ? 'Mandatory Check-Out (Live Selfie)'
            : 'Mandatory Check-In (Live Selfie + GPS)'
        }
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          {/* Camera Section */}
          <div className="space-y-2">
            <p className="text-xs font-semibold flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#163b76]" /> 1. Live Selfie (Gallery uploads disabled)
            </p>
            {cameraError ? (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {cameraError}
                <button type="button" onClick={startCamera} className="block mt-2 font-semibold underline">
                  Retry Camera
                </button>
              </div>
            ) : selfiePreview ? (
              <div className="space-y-2">
                <img src={selfiePreview} alt="Captured selfie" className="w-full h-56 object-cover rounded-lg border" />
                <button type="button" onClick={retakeSelfie} className="text-xs font-semibold text-[#163b76] hover:underline">
                  Retake Selfie
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-56 bg-slate-900 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={takeSelfie}
                  className="w-full py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
                >
                  Capture Live Selfie
                </button>
              </div>
            )}
          </div>

          {/* GPS Section */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <p className="text-xs font-semibold flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#163b76]" /> 2. Device GPS Location
            </p>
            {gpsLoading ? (
              <p className="text-xs text-slate-500">Acquiring high-accuracy GPS location...</p>
            ) : gpsError ? (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {gpsError}
                <button type="button" onClick={captureGps} className="block mt-2 font-semibold underline">
                  Retry GPS
                </button>
              </div>
            ) : gpsData ? (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                <strong>Location captured:</strong> {gpsData.latitude.toFixed(6)}, {gpsData.longitude.toFixed(6)} (±{gpsData.accuracy}m accuracy)
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={closeCheckInModal} className="px-4 py-2 rounded-lg border text-sm">
              Cancel
            </button>
            <button
              type="button"
              disabled={!selfieBlob || (modalMode === 'checkin' && !gpsData) || submitting}
              onClick={submitStrictCheckIn}
              className="px-4 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium disabled:opacity-40"
            >
              {submitting
                ? 'Submitting...'
                : modalMode === 'checkout'
                ? 'Confirm Check-Out'
                : 'Confirm Check-In'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Evidence Preview Modal */}
      <Modal isOpen={Boolean(previewRecord)} onClose={() => setPreviewRecord(null)} title={`Attendance Evidence — ${previewRecord?.userId?.name || previewRecord?.employeeName || ''}`}>
        {previewRecord && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {previewRecord.selfieUrl && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Check-In Selfie</p>
                  <img
                    src={buildAuthorizedDownloadUrl(previewRecord.selfieUrl)}
                    alt="Check-in selfie"
                    className="w-full h-48 object-cover rounded-lg border"
                  />
                </div>
              )}
              {previewRecord.checkOutSelfieUrl && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Check-Out Selfie</p>
                  <img
                    src={buildAuthorizedDownloadUrl(previewRecord.checkOutSelfieUrl)}
                    alt="Check-out selfie"
                    className="w-full h-48 object-cover rounded-lg border"
                  />
                </div>
              )}
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border space-y-1 text-xs">
              <p><strong>Date:</strong> {previewRecord.date}</p>
              <p><strong>Check-in:</strong> {previewRecord.checkIn ? formatDateTime(previewRecord.checkIn) : '—'}</p>
              <p>
                <strong>GPS Coordinates:</strong>{' '}
                {previewRecord.gpsLatitude !== null && previewRecord.gpsLongitude !== null
                  ? `${previewRecord.gpsLatitude.toFixed(6)}, ${previewRecord.gpsLongitude.toFixed(6)} (±${previewRecord.gpsAccuracy || 0}m)`
                  : 'Not recorded'}
              </p>
              <p><strong>Verification:</strong> {previewRecord.locationVerificationStatus}</p>
              {previewRecord.gpsLatitude !== null && previewRecord.gpsLongitude !== null && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${previewRecord.gpsLatitude}&mlon=${previewRecord.gpsLongitude}#map=17/${previewRecord.gpsLatitude}/${previewRecord.gpsLongitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#163b76] font-semibold hover:underline pt-1"
                >
                  <MapPin className="w-3.5 h-3.5" /> Open Location on Map
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Correction Modal */}
      <Modal isOpen={corrOpen} onClose={() => setCorrOpen(false)} title="Request Attendance Correction">
        <form onSubmit={submitCorrection} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Date *</label>
            <input type="date" required value={corrForm.date} onChange={(e) => setCorrForm({ ...corrForm, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Reason *</label>
            <textarea required rows={3} value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrOpen(false)} className="px-4 py-2 rounded-lg border text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#163b76] text-white text-sm font-medium">Submit</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
